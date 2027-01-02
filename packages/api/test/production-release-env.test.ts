import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {spawnSync} from 'node:child_process';
import {expect,it} from 'vitest';

const root=resolve(__dirname,'../../..');
const require=createRequire(import.meta.url);
// YAML is an existing Vite dependency; use that installed tooling parser,
// rather than a regex that could miss a mis-indented production mutation job.
const fromVitest=createRequire(require.resolve('vitest/package.json'));
const fromVite=createRequire(fromVitest.resolve('vite/package.json'));
const {parse}=fromVite('yaml');
const production=parse(readFileSync(resolve(root,'.github/workflows/deploy.yml'),'utf8'));
const ci=parse(readFileSync(resolve(root,'.github/workflows/ci.yml'),'utf8'));
const releaseWorkflows=['deploy.yml','deploy-dev.yml','maintain-dev-search.yml'].map(file=>
  parse(readFileSync(resolve(root,'.github/workflows',file),'utf8')));
const load=(file:string)=>import(/* @vite-ignore */ resolve(root,'scripts',file));
const sha='a'.repeat(40),other='b'.repeat(40);

it.each(['failure','cancelled','skipped','',undefined])('refuses production operations after CI result %s',async checkResult=>{
  const {assertProductionRelease}=await load('release-policy.mjs');
  expect(()=>assertProductionRelease({checkResult,expectedSha:sha,actualSha:sha})).toThrow('successful CI');
});
it('accepts only an exact immutable successful checked commit',async()=>{
  const {assertProductionRelease}=await load('release-policy.mjs');
  expect(()=>assertProductionRelease({checkResult:'success',expectedSha:sha,actualSha:sha})).not.toThrow();
  for(const [expectedSha,actualSha] of [[sha,other],['main',sha],['a'.repeat(12),sha],[sha,'main']])expect(()=>assertProductionRelease({checkResult:'success',expectedSha,actualSha})).toThrow();
});
it('gates EVERY production mutation under successful reusable CI and the same SHA',()=>{
  expect(Object.keys(production.jobs)).toEqual(['check','deploy']);
  expect(production.jobs.check.uses).toBe('./.github/workflows/ci.yml');
  expect(production.jobs.check.with.checkout_sha).toBe('${{ github.sha }}');
  const job=production.jobs.deploy;
  expect(job.needs).toBe('check');expect(job.if).toBe("${{ needs.check.result == 'success' && github.ref == 'refs/heads/main' }}");
  expect(job.env.SST_STAGE).toBe('production');expect(production.env.AWS_SECRET_ACCESS_KEY).toBeUndefined();
  expect(production.concurrency['cancel-in-progress']).toBe(false);
  const checkout=job.steps.find((s:any)=>s.uses?.startsWith('actions/checkout@'));expect(checkout.with.ref).toBe('${{ github.sha }}');
  const guard=job.steps.findIndex((s:any)=>s.run==='node scripts/verify-release-commit.mjs');expect(guard).toBeGreaterThan(0);
  expect(job.steps[guard].env.RELEASE_CHECK_RESULT).toBe('${{ needs.check.result }}');
  const mutations=job.steps.map((s:any,i:number)=>({s,i})).filter(({s}:any)=>/secret set|set-(?:openai|generation)-secret\.mjs|db:migrate|sst deploy|update-distribution|change-resource-record-sets/.test(s.run??''));
  expect(mutations).toHaveLength(10);
  for(const {s,i} of mutations){expect(i).toBeGreaterThan(guard);expect(s.if??'').not.toMatch(/always|failure|cancelled/);expect(s.if).toContain('!inputs.preview_only');}
  for(const j of Object.values(ci.jobs) as any[])for(const step of j.steps??[])if(step.uses?.startsWith('actions/checkout@'))expect(step.with.ref).toBe('${{ inputs.checkout_sha || github.sha }}');
});
it('pins third-party actions and keeps the checkout token out of Git config',()=>{
  for(const workflow of [ci,...releaseWorkflows]){
    for(const job of Object.values(workflow.jobs) as any[]){
      for(const step of job.steps??[]){
        if(!step.uses||step.uses.startsWith('./'))continue;
        expect(step.uses).toMatch(/@[a-f0-9]{40}$/);
        if(step.uses.startsWith('actions/checkout@'))expect(step.with['persist-credentials']).toBe(false);
      }
    }
  }
});
it('passes deployment secrets only to named runner steps, outside setup and artifacts',()=>{
  for(const workflow of releaseWorkflows){
    expect(JSON.stringify(workflow.env??{})).not.toContain('secrets.');
    for(const job of Object.values(workflow.jobs) as any[]){
      expect(JSON.stringify(job.env??{})).not.toContain('secrets.');
      for(const step of job.steps??[]){
        expect(String(step.if??'')).not.toContain('secrets.');
        if(step.uses||step.run?.includes('pnpm install')){
          expect(JSON.stringify(step)).not.toContain('secrets.');
        }
      }
    }
  }
});
it('the CLI refuses a mismatched ref without echoing environment secrets',()=>{
  const p=spawnSync(process.execPath,[resolve(root,'scripts/verify-release-commit.mjs')],{cwd:root,encoding:'utf8',env:{...process.env,EXPECTED_RELEASE_SHA:sha,RELEASE_CHECK_RESULT:'success',SECRET_PROBE:'DO_NOT_PRINT'}});
  expect(p.status).toBe(1);expect(p.stdout+p.stderr).not.toContain('DO_NOT_PRINT');
});
it('wires explicit stage options without defaulting privacy or alert destinations',()=>{
  const development=parse(readFileSync(resolve(root,'.github/workflows/deploy-dev.yml'),'utf8'));
  for(const key of ['WAKA_OPENROUTER_DATA_COLLECTION','WAKA_OPENROUTER_REQUIRE_ZDR','WAKA_OPERATIONS_ALERT_TOPIC_ARN','WAKA_ALERT_SNS_TOPIC_ARN']){
    expect(production.jobs.deploy.env[key]).toBe('${{ vars.'+key+'_PRODUCTION }}');
    expect(development.env[key]).toBe('${{ vars.'+key+'_DEVELOPMENT }}');
  }
});
it('reconciles only source-established values and same-stage credentials, preserving existing values',async()=>{
  const {stageEnvAdditions,redactedStageInventory}=await load('stage-env-policy.mjs');
  const current={AUTH_SECRET:'PROD_AUTH_PRIVATE',AWS_ACCESS_KEY_ID_APP:'PROD_ACCESS_PRIVATE',AWS_SECRET_ACCESS_KEY_APP:'PROD_SECRET_PRIVATE',PUBLIC_WEB_URL:'https://custom.example',WAKA_OPENROUTER_REQUIRE_ZDR:'1'};
  const add=stageEnvAdditions('production',current);
  expect(add.AUTH_SECRET).toBeUndefined();expect(add.PUBLIC_WEB_URL).toBeUndefined();expect(add.WAKA_OPENROUTER_REQUIRE_ZDR).toBeUndefined();
  expect(add.AWS_ACCESS_KEY_ID).toBe(current.AWS_ACCESS_KEY_ID_APP);expect(add.AWS_SECRET_ACCESS_KEY).toBe(current.AWS_SECRET_ACCESS_KEY_APP);
  expect(add.WAKA_CONVERSATION_REPLIES).toBe('1');expect(add.WAKA_TRUSTED_PROXY_HOPS).toBe('');expect(add.ATTACHMENTS_BUCKET).toBe('');
  expect(JSON.stringify(redactedStageInventory('production',current,add))).not.toMatch(/PROD_AUTH_PRIVATE|PROD_ACCESS_PRIVATE|PROD_SECRET_PRIVATE|custom\.example/);
});
it('rejects invalid privacy/destination settings without manufacturing missing choices',async()=>{
  const {validateStageOptions}=await load('stage-env-policy.mjs');
  expect(()=>validateStageOptions({})).not.toThrow();
  for(const x of [{WAKA_OPENROUTER_DATA_COLLECTION:'allow'},{WAKA_OPENROUTER_REQUIRE_ZDR:'yes'},{WAKA_OPERATIONS_ALERT_TOPIC_ARN:'https://example.test'},{WAKA_TRUSTED_PROXY_HOPS:'guess'},{WAKA_TRUSTED_PROXY_HOPS:'0'},{WAKA_TRUSTED_PROXY_HOPS:'2'},{WAKA_WAF_ENABLED:'yes'},{WAKA_TIRO:'true'},{WAKA_TIRO:'on'},{WAKA_TIRO:'on',TIRO_API_KEY:'badformat'}])expect(()=>validateStageOptions(x)).toThrow();
  /* empty is unset: the reconciled default; 1 and off are valid for locked CloudFront stages */
  expect(()=>validateStageOptions({WAKA_TRUSTED_PROXY_HOPS:'',WAKA_TIRO:''})).not.toThrow();
  expect(()=>validateStageOptions({WAKA_TRUSTED_PROXY_HOPS:'1',WAKA_WAF_ENABLED:'1'})).not.toThrow();
  expect(()=>validateStageOptions({WAKA_TRUSTED_PROXY_HOPS:'off',WAKA_WAF_ENABLED:'0'})).not.toThrow();
  expect(()=>validateStageOptions({WAKA_TIRO:'on',TIRO_API_KEY:'ws_1.secret_token_123456'})).not.toThrow();
  const {setTiroSecret,setApnsSecret,setFcmSecret}=await load('set-openai-secret.mjs');
  expect(await setTiroSecret({key:'',stage:'development'})).toMatchObject({secret:'TiroApiKey',skipped:true});
  expect(await setApnsSecret({key:'',stage:'development'})).toMatchObject({secret:'ApnsKeyP8',skipped:true});
  expect(await setFcmSecret({key:'',stage:'development'})).toMatchObject({secret:'FcmServiceAccountJson',skipped:true});
  await expect(setTiroSecret({key:'badformat',stage:'development'})).rejects.toThrow('Tiro key');
});

/* docs/operations/the-week-runbook.md: three settings and a deploy. No default anywhere is on. */
it('a program is turned on by three settings of the stage, and half of them stops the deploy with what is missing',async()=>{
  const development=parse(readFileSync(resolve(root,'.github/workflows/deploy-dev.yml'),'utf8'));
  for(const [stage,env,steps] of [['PRODUCTION',production.jobs.deploy.env,production.jobs.deploy.steps],['DEVELOPMENT',development.env,Object.values(development.jobs as any).flatMap((job:any)=>job.steps??[])]] as any[]){
    expect(env.WAKA_COHORTS,'no default: unset is off').toBe('${{ vars.WAKA_COHORTS_'+stage+' }}');
    const needs=steps.filter((s:any)=>/^(?:pnpm sst deploy|node scripts\/preview-production\.mjs|node scripts\/validate-stage-options\.mjs)/.test(s.run??''));
    expect(needs.length).toBe(stage==='PRODUCTION'?3:2);
    for(const step of needs)for(const key of ['WAKA_ADMIN_EMAILS','WAKA_COHORT_ORGANIZERS'])expect(step.env[key],step.name).toBe('${{ secrets.'+key+'_'+stage+' }}');
  }
  const {validateStageOptions,STAGE_OPTION_KEYS,stageEnvAdditions}=await load('stage-env-policy.mjs');
  expect(STAGE_OPTION_KEYS).toEqual(expect.arrayContaining(['WAKA_COHORTS','WAKA_COHORT_ORGANIZERS']));
  for(const stage of ['production','development'])expect(stageEnvAdditions(stage,{}).WAKA_COHORTS).toBe('');
  const on={WAKA_COHORTS:'1',WAKA_COHORT_ORGANIZERS:'Runner@example.test',WAKA_ADMIN_EMAILS:'founder@example.test; runner@example.test'};
  for(const fine of [on,{WAKA_COHORTS:''},{WAKA_COHORTS:'0'},{WAKA_COHORT_ORGANIZERS:'runner@example.test'}])expect(()=>validateStageOptions(fine)).not.toThrow();
  for(const wrong of [{WAKA_COHORTS:'true'},{...on,WAKA_COHORT_ORGANIZERS:''},{...on,WAKA_COHORT_ORGANIZERS:'runner'},{...on,WAKA_ADMIN_EMAILS:''},{...on,WAKA_ADMIN_EMAILS:'founder@example.test'}])expect(()=>validateStageOptions(wrong)).toThrow(/WAKA_COHORT/);
  const said=spawnSync(process.execPath,[resolve(root,'scripts/validate-stage-options.mjs')],{encoding:'utf8',env:{PATH:process.env.PATH,...on,WAKA_ADMIN_EMAILS:'founder@example.test'}});
  expect(said.status).toBe(1);expect(said.stderr).toContain('is not in WAKA_ADMIN_EMAILS');expect(said.stdout+said.stderr).not.toContain('@');
});

it('preview has no route into any production mutation and supplies only the missing proposed secret in memory',()=>{
 const preview=production.jobs.deploy.steps.find((s:any)=>s.run==='node scripts/preview-production.mjs');
 expect(production.jobs.deploy.env.WAKA_SIGNUP_ADMISSION).toBe("${{ vars.WAKA_SIGNUP_ADMISSION_PRODUCTION || 'closed' }}");
 expect(production.jobs.deploy.env.WAKA_TURNSTILE_SITE_KEY).toBe("${{ vars.WAKA_SIGNUP_ADMISSION_PRODUCTION == 'turnstile' && vars.WAKA_TURNSTILE_SITE_KEY_PRODUCTION || '' }}");
 expect(preview.if).toBe('${{ inputs.preview_only }}');
 expect(preview.env.SST_SECRET_OpenRouterApiKey).toBe('${{ secrets.OPENROUTER_API_KEY }}');
 expect(preview.env.SST_SECRET_OpenAiApiKey).toBe("${{ env.WAKA_GENERATION_PROVIDER == 'openai' && secrets.OPENAI_API_KEY_DEVELOPMENT || '' }}");
 expect(preview.env.SST_SECRET_TurnstileSecret).toBe("${{ vars.WAKA_SIGNUP_ADMISSION_PRODUCTION == 'turnstile' && secrets.TURNSTILE_SECRET_PRODUCTION || '' }}");
 expect(preview.env.SST_SECRET_TiroApiKey).toBe('${{ secrets.TIRO_API_KEY_PRODUCTION }}');
 expect(preview.env.WAKA_TIRO).toBe("${{ secrets.TIRO_API_KEY_PRODUCTION != '' && 'on' || '' }}");
 expect(readFileSync(resolve(root,'scripts/preview-production.mjs'),'utf8')).not.toMatch(/secret set|set-(?:openai|generation)-secret\.mjs|db:migrate|sst deploy|change-resource-record-sets/);
});

it('auto-releases only main pushes, with exact-event CI and no duplicate direct main CI trigger',()=>{
 expect(production.on.push.branches).toEqual(['main']);
 expect(production.on.pull_request).toBeUndefined();
 expect(production.on.workflow_dispatch.inputs.preview_only.default).toBe(false);
 expect(production.on.workflow_dispatch.inputs.release_legacy_alias.default).toBe(false);
 expect(ci.on).toHaveProperty('pull_request');expect(ci.on.push).toBeUndefined();
 const steps=production.jobs.deploy.steps;
 const alias=steps.find((s:any)=>s.name==='Release legacy CloudFront alias');
 expect(alias.if).toContain("github.event_name == 'workflow_dispatch'");
 expect(alias.if).toContain('inputs.release_legacy_alias');
 for(const s of steps.filter((s:any)=>/secret set|set-(?:openai|generation)-secret\.mjs|db:migrate|sst deploy|change-resource-record-sets/.test(s.run??'')))expect(s.if).toBe(s.name==='Set production signup secret through stdin'?"${{ !inputs.preview_only && env.WAKA_SIGNUP_ADMISSION == 'turnstile' }}":'${{ !inputs.preview_only }}');
 // Absent inputs on push take the actual-deploy path; preview remains explicit.
 const deployFor=(event:string,branch:string,preview=false)=>event==='push'?branch==='main':event==='workflow_dispatch'&&!preview;
 expect(deployFor('push','main')).toBe(true);expect(deployFor('push','dev')).toBe(false);expect(deployFor('push','release/candidate')).toBe(false);
 expect(deployFor('pull_request','main')).toBe(false);expect(deployFor('workflow_dispatch','release/candidate',true)).toBe(false);
});
it('asks production’s own database whether it keeps prepared statements before any server is told to use them',()=>{
 const steps=production.jobs.deploy.steps,check=steps.findIndex((s:any)=>s.run==='node scripts/check-prepared-transport.mjs'),deploy=steps.findIndex((s:any)=>/sst deploy/.test(s.run??''));
 expect(check).toBeGreaterThan(0);expect(check).toBeLessThan(deploy);expect(steps[check].if).toBe('${{ !inputs.preview_only }}');expect(steps[check]).not.toHaveProperty('continue-on-error');
 expect(production.jobs.deploy.env.WAKA_PRODUCTION_PREPARED_QUERIES).toBe("${{ vars.WAKA_PRODUCTION_PREPARED_QUERIES || '1' }}");
});

/* 2026-12-29: the suite runs in parts on machines of its own. A part the
   matrix does not hold, or one that may fail quietly, would be tests nobody runs. */
it('runs every part of the database suite, and lets none of them fail quietly',()=>{
  const job=ci.jobs.database,parts:number[]=job.strategy.matrix.part;
  const run:string=job.steps.at(-1).run;
  expect(parts).toEqual(parts.map((_,index)=>index+1));
  expect(run).toContain(`--shard=\${{ matrix.part }}/${parts.length} `);
  expect([job,...job.steps].some(row=>row['continue-on-error'])).toBe(false);
  expect(job.if).toBe(ci.jobs.check.if);
});
