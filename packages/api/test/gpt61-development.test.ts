/** WHAT THIS MOCKS, AND WHY: actual SST initializer expressions run with local
 * `sst.Secret` and resource-value stand-ins; no cloud API or real key is used.
 * `launch` models the secret subprocess stdin/argv boundary, not SST uptime.
 * CLI audit coverage uses the existing explicit executable-fixture transport. */
import {afterEach,expect,it,vi} from 'vitest';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {spawnSync} from 'node:child_process';
import ts from 'typescript';
import {hostedModelProfile} from '../../../infra/hosted-generation.mjs';
import profile from '../../../infra/model-profile.json';
import {TEXT_TASK_ENV,nativeAnthropicTask,nativeGptTask} from '../src/lib/model-routing';
import {executeAuditCli} from './helpers/audit-cli';
afterEach(()=>vi.unstubAllEnvs());
const root=resolve(__dirname,'../../..'),source=readFileSync(resolve(root,'sst.config.ts'),'utf8');
const ast=ts.createSourceFile('sst.config.ts',source,ts.ScriptTarget.Latest,true,ts.ScriptKind.TS);
function initializer(name:string){let expression='';const walk=(n:ts.Node)=>{if(ts.isVariableDeclaration(n)&&n.name.getText(ast)===name)expression=n.initializer!.getText(ast);ts.forEachChild(n,walk);};walk(ast);if(!expression)throw Error('Missing tested SST initializer');return expression;}
it('executes the real run declarations in order, rejecting the previous stage-predicate TDZ',()=>{
 const declarations:ts.VariableDeclaration[]=[];
 const walk=(n:ts.Node)=>{if(ts.isVariableDeclaration(n)&&['isDevelopmentDomain','isModelProfileStage','openAiApiKey'].includes(n.name.getText(ast)))declarations.push(n);ts.forEachChild(n,walk);};walk(ast);
 expect(declarations).toHaveLength(3);
 const run=(ordered:ts.VariableDeclaration[],stage:string)=>{
  const created:string[]=[];class Secret{constructor(name:string){created.push(name);}}
  // Execute actual declarations, without supplying a precomputed stage predicate.
  Function('sst','$app','modelProfile',ordered.map(n=>'const '+n.getText(ast)+';').join('\n')+'\nreturn openAiApiKey;')({Secret},{stage},profile);return created;
 };
 for(const stage of ['development','dev','production','local'])expect(run(declarations,stage)).toEqual(['development','dev','production'].includes(stage)?['OpenAiApiKey']:[]);
 const oldOrder=[declarations.find(n=>n.name.getText(ast)==='openAiApiKey')!,...declarations.filter(n=>n.name.getText(ast)!=='openAiApiKey')];
 expect(()=>run(oldOrder,'development')).toThrow(ReferenceError);
});
it('creates just the active generation secret for a hosted stage',()=>{
 for(const enabled of [false,true])for(const provider of ['openai','anthropic']){
  const created:string[]=[];class Secret{constructor(name:string){created.push(name);}}
  for(const name of ['openAiApiKey','anthropicApiKey']){
   Function('isModelProfileStage','modelProfile','sst',`return (${initializer(name)});`)(enabled,{WAKA_GENERATION_PROVIDER:provider},{Secret});
  }
  expect(created).toEqual(enabled?[provider==='openai'?'OpenAiApiKey':'AnthropicApiKey']:[]);
 }
});
it('executes the actual environment initializer for production and dev without leaking key scope',()=>{
 for(const dev of [false,true])for(const provider of ['openai','anthropic']){
  const modelProfile=hostedModelProfile(provider);
  const bindings={modelProfile,isModelProfileStage:true,openAiApiKey:provider==='openai'?{value:'SYNTHETIC_OPENAI'}:undefined,
   anthropicApiKey:provider==='anthropic'?{value:'SYNTHETIC_CLAUDE'}:undefined,
   googleClientId:{value:'google'},googleClientSecret:{value:'google-secret'},sessionSecret:{value:'session'},jwtSecret:{value:'jwt'},dbConnectionUrl:{value:'db'},geminiApiKey:{value:'gemini'},openRouterApiKey:{value:'or'},attachmentsBucket:{name:'bucket'},vaultBucket:{name:'vault'},AWS_REGION:'us-west-2',publicApiUrl:undefined,publicWebUrl:undefined,isDevelopmentDomain:dev,$app:{stage:dev?'development':'production'},process:{env:{}}};
  const env=Function(...Object.keys(bindings),`return (${initializer('runtimeEnvironment')});`)(...Object.values(bindings));
  expect(env).toMatchObject(modelProfile);
  expect(env.OPENAI_API_KEY).toBe(provider==='openai'?'SYNTHETIC_OPENAI':undefined);
  expect(env.ANTHROPIC_API_KEY).toBe(provider==='anthropic'?'SYNTHETIC_CLAUDE':undefined);
 }
 expect(source.match(/OPENAI_API_KEY:/g)).toHaveLength(1);
 expect(source.match(/\.\.\.runtimeEnvironment/g)).toHaveLength(2);expect(source.match(/environment: runtimeEnvironment/g)).toHaveLength(1);
 for(const task of Object.keys(TEXT_TASK_ENV) as Array<keyof typeof TEXT_TASK_ENV>){
  const gpt=nativeGptTask(task),claude=nativeAnthropicTask(task);
  expect(gpt.model).toBe(task==='synthesize'||task==='review'||task==='principles'?'gpt-6.1-sol':'gpt-6.1-terra');expect(gpt.effort).toBe(task==='synthesize'?'medium':'low');
  expect(claude.model).toBe(task==='synthesize'?'claude-opus-5-6':task==='review'||task==='principles'?'claude-sonnet-5-6':'claude-haiku-5-5');expect(claude.effort).toBe(task==='synthesize'?'medium':task==='chat'?'none':'low');}
});
it('sends the same secret through stdin for exact supported stages and keeps child diagnostics private',async()=>{
 const {setOpenAiSecret,setAnthropicSecret}=await import(/* @vite-ignore */resolve(root,'scripts/set-generation-secret.mjs'));
 const run=(status:number)=>{let input='';const child=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),stderr:new PassThrough()});child.stdin.on('data',b=>input+=String(b));child.stdin.on('finish',()=>{child.stderr.write('PRIVATE_KEY_AND_PROVIDER_CANARY');queueMicrotask(()=>child.emit('close',status));});const launch=vi.fn(()=>child);return {launch,getInput:()=>input};};
 for(const name of ['OPENAI_API_KEY','OPENAI_API_KEY_DEVELOPMENT','OPENAI_API_KEY_PRODUCTION','SST_SECRET_OpenAiApiKey'])vi.stubEnv(name,'SYNTHETIC_PRIVATE_KEY');
 const success=run(0);expect((await setOpenAiSecret({key:'SYNTHETIC_PRIVATE_KEY',stage:'development',launch:success.launch})).passed).toBe(true);
 expect(success.getInput()).toBe('SYNTHETIC_PRIVATE_KEY');const [command,args,options]=success.launch.mock.calls[0] as unknown as [string,string[],any];
 expect(command).toBe('pnpm');expect(args).toEqual(['sst','secret','set','OpenAiApiKey','--stage','development']);for(const name of ['OPENAI_API_KEY','OPENAI_API_KEY_DEVELOPMENT','OPENAI_API_KEY_PRODUCTION','SST_SECRET_OpenAiApiKey'])expect(options.env).not.toHaveProperty(name);expect(JSON.stringify(args)).not.toContain('SYNTHETIC_PRIVATE_KEY');
 const claudeRun=run(0);
 vi.stubEnv('ANTHROPIC_API_KEY','SYNTHETIC_ANTHROPIC_KEY');
 const claudeResult=await setAnthropicSecret({key:'SYNTHETIC_ANTHROPIC_KEY',stage:'production',launch:claudeRun.launch});
 expect(claudeResult.secret).toBe('AnthropicApiKey');
 expect(claudeRun.getInput()).toBe('SYNTHETIC_ANTHROPIC_KEY');
 const [,claudeArgs,claudeOptions]=claudeRun.launch.mock.calls[0] as unknown as [string,string[],any];
 expect(claudeArgs).toEqual(['sst','secret','set','AnthropicApiKey','--stage','production']);
 expect(claudeOptions.env).not.toHaveProperty('ANTHROPIC_API_KEY');
 expect(claudeOptions.env).not.toHaveProperty('OPENAI_API_KEY');
 const prod=run(0);expect((await setOpenAiSecret({key:'SYNTHETIC_PRIVATE_KEY',stage:'production',launch:prod.launch})).stage).toBe('production');expect(prod.getInput()).toBe('SYNTHETIC_PRIVATE_KEY');expect(prod.launch.mock.calls[0]![1]).toEqual(['sst','secret','set','OpenAiApiKey','--stage','production']);
 for(const stage of ['', 'local','prod',' production'])await expect(setOpenAiSecret({key:'SYNTHETIC_PRIVATE_KEY',stage,launch:success.launch})).rejects.toThrow('explicit development/dev/production');
 for(const key of ['', 'a'.repeat(4097),'SYNTHETIC\nPRIVATE'])await expect(setOpenAiSecret({key,stage:'production',launch:success.launch})).rejects.toThrow('missing or malformed');
 const fail=run(1);await expect(setOpenAiSecret({key:'SYNTHETIC_PRIVATE_KEY',stage:'development',launch:fail.launch})).rejects.toThrow(/child_exit=1 categories=unknown/);
 await expect(setOpenAiSecret({key:'SYNTHETIC_PRIVATE_KEY',stage:'dev',launch:()=>{throw Error('PRIVATE_START_ERROR');}})).rejects.toThrow(/^OpenAI secret setup: child_start_failed$/);
});
it('limits the development Actions key to the three setup/audit steps',()=>{
 const workflow=readFileSync(resolve(root,'.github/workflows/deploy-dev.yml'),'utf8');
 const steps=workflow.split(/\n      - name: /).slice(1);
 const exposed=steps.filter(step=>step.includes('secrets.OPENAI_API_KEY_DEVELOPMENT'));
 expect(exposed.map(step=>step.split('\n')[0])).toEqual(['Validate AWS deployment credentials','Set development generation secret through stdin','Verify deployed chat configuration']);
 expect(workflow.match(/secrets\.OPENAI_API_KEY_DEVELOPMENT/g)).toHaveLength(3);
 expect(workflow).not.toContain('secrets.OPENAI_API_KEY }}');
 expect(workflow.slice(0,workflow.indexOf('\n    steps:'))).not.toContain('OPENAI_API_KEY');
});
function auditFixture(){
 const outputs={apiFunctionName:'api',backgroundWorkerFunctionName:'worker',principleRefreshFunctionName:'principle',monitorCleanupFunctionName:'cleanup'},expected={stage:'development',openAi:'PRIVATE_KEY',database:'PRIVATE_DB',replies:'1'};
 const env={...profile,OPENROUTER_GENERATION_MODEL:'deepseek/deepseek-v4.1-flash-1017',OPENAI_API_KEY:expected.openAi,DB_CONNECTION_URL:expected.database,WAKA_STAGE:'development',WAKA_CONVERSATION_REPLIES:'1',SST_RESOURCE_App:JSON.stringify({name:'waka',stage:'development'}),WAKA_BACKGROUND_WORKER_FUNCTION:'worker'};
 const transport:Record<string,unknown>={api:'1',worker:'1'};
 const read=(args:string[])=>args[0]==='sts'?{Account:'123456789012'}:args.at(-1)==='cleanup'?{FunctionName:'cleanup',FunctionArn:'arn:aws:lambda:us-west-2:123456789012:function:cleanup',Environment:{Variables:{SST_RESOURCE_App:JSON.stringify({name:'waka',stage:'development'})}}}:{FunctionName:args.at(-1),FunctionArn:`arn:aws:lambda:us-west-2:123456789012:function:${args.at(-1)}`,Environment:{Variables:{...env,...(args.at(-1)==='api'?{WAKA_ENROLL_NEW_EMPTY_HUMAN_EMBEDDING_2:'1',WAKA_SIGNUP_ADMISSION:'off'}:{}),...(transport[String(args.at(-1))]===undefined?{}:{WAKA_DB_PREPARED_QUERIES:transport[String(args.at(-1))]})}}};return {outputs,expected,env,transport,read};
}
it('audits all three actual model-runtime bindings and refuses missing/wrong profile/key/identity',async()=>{
 const {auditDevelopmentGpt}=await import(/* @vite-ignore */resolve(root,'scripts/dev-gpt-config-audit.mjs'));
 const accepted=auditDevelopmentGpt(auditFixture());expect(accepted.passed).toBe(true);expect(Object.keys(accepted.checks).sort()).toEqual(['api','worker','principleRefresh'].flatMap(role=>['Identity','Stage','OpenAiKey','Database','Profile','Chat','DatabaseTransport'].map(field=>role+field)).concat(['workerPointer','newHumanEmbeddingEnrollment','signupAdmissionIsolated']).sort());
 for(const [role,flag] of [['api',undefined],['api','0'],['api','true'],['worker','0'],['worker','1'],['principle','0'],['principle','1']]){const f=auditFixture();const r=auditDevelopmentGpt({...f,read:(args:string[])=>{const row=f.read(args);if(args.at(-1)===role&&'Environment' in row)Object.assign(row.Environment!.Variables,{WAKA_ENROLL_NEW_EMPTY_HUMAN_EMBEDDING_2:flag});return row;}});expect(r.passed).toBe(false);expect(r.checks.newHumanEmbeddingEnrollment).toBe(false);}
 for(const [role,value] of [['api',undefined],['api','0'],['worker','true'],['principle','1']]){const f=auditFixture();f.transport[String(role)]=value;const report=auditDevelopmentGpt(f);expect(report.passed).toBe(false);expect(report.checks[role==='principle'?'principleRefreshDatabaseTransport':role+'DatabaseTransport']).toBe(false);}
 for(const patch of [{OPENAI_API_KEY:'wrong'},{WAKA_MODEL_CHAT:'deepseek/deepseek-v4.1-flash-1017'},{WAKA_MODEL_SYNTHESIZE:'gpt-6.1-terra'},{WAKA_GENERATION_PROVIDER:'openrouter'},{SST_RESOURCE_App:'{}'},{WAKA_STAGE:'production'},{SST_RESOURCE_App:JSON.stringify({name:'waka',stage:'production'})}]){const f=auditFixture();Object.assign(f.env,patch);const r=auditDevelopmentGpt(f);expect(r.passed).toBe(false);expect(JSON.stringify(r)).not.toMatch(/PRIVATE_KEY|PRIVATE_DB/);}
 const wrongExpectedStage=auditFixture();wrongExpectedStage.expected.stage='production';expect(auditDevelopmentGpt(wrongExpectedStage).passed).toBe(false);
 const f=auditFixture();expect(auditDevelopmentGpt({...f,read:()=>({})}).passed).toBe(false);
});
it('executes the audit CLI with isolated fake AWS and emits valid safe failure/success artifacts',async()=>{
 const {auditDevelopmentGpt}=await import(/* @vite-ignore */resolve(root,'scripts/dev-gpt-config-audit.mjs')),f=auditFixture(),responses:Record<string,any>={};
 auditDevelopmentGpt({...f,read:(args:string[])=>{const json=f.read(args);responses[JSON.stringify(args)]={json};return json;}});
 const r=executeAuditCli('dev-gpt-config-audit.mjs',{outputs:f.outputs,responses,env:{OPENAI_API_KEY:f.expected.openAi,DB_CONNECTION_URL:f.expected.database,WAKA_CONVERSATION_REPLIES:'1',SST_STAGE:'development'}});
 expect(r.status).toBe(0);expect(JSON.parse(r.stdout).passed).toBe(true);expect(r.stdout+r.stderr).not.toMatch(/PRIVATE_KEY|PRIVATE_DB/);
});

it('executes actual API/worker environment expressions; the hosted API and worker prepare, a switch puts production back, other consumers stay unprepared',()=>{
 function environment(name:string){let value='';const walk=(n:ts.Node)=>{if(ts.isVariableDeclaration(n)&&n.name.getText(ast)===name&&n.initializer&&ts.isNewExpression(n.initializer)){const options=n.initializer.arguments?.[1];if(options&&ts.isObjectLiteralExpression(options))for(const p of options.properties)if(ts.isPropertyAssignment(p)&&p.name.getText(ast)==='environment')value=p.initializer.getText(ast);}ts.forEachChild(n,walk);};walk(ast);if(!value)throw Error('Missing runtime environment');return value;}
 const prepares=(stage:string,setting?:string)=>Function('isDevelopmentDomain','$app','process',`return (${initializer('preparedQueries')});`)(['development','dev'].includes(stage),{stage},{env:setting===undefined?{}:{WAKA_PRODUCTION_PREPARED_QUERIES:setting}});
 expect(prepares('someone')).toBe(false);
 for(const isDevelopmentDomain of [false,true])for(const name of ['api','backgroundWorker'])for(const challenge of [false,true])for(const setting of [undefined,'1','0']){
  const env=Function('signupAdmissionMode','turnstileSecret','tiroApiKey','apnsKeyP8','fcmServiceAccountJson','process','isDevelopmentDomain','publicDomain','$app','runtimeEnvironment','jobWakeGroup','jobWakeRole','backgroundWorker','productionAlerts','preparedQueries',`return (${environment(name)});`)(challenge?'turnstile':'off',challenge?{value:'SYNTHETIC_CHALLENGE_SECRET'}:undefined,challenge?{value:'SYNTHETIC_TIRO_SECRET'}:undefined,challenge?{value:'SYNTHETIC_APNS_SECRET'}:undefined,challenge?{value:'SYNTHETIC_FCM_SECRET'}:undefined,{env:{WAKA_TURNSTILE_SITE_KEY:'synthetic-site-key'}},isDevelopmentDomain,isDevelopmentDomain?'dev.waka.im':'waka.im',{stage:isDevelopmentDomain?'development':'production'},{WAKA_STAGE:isDevelopmentDomain?'development':'production'},{name:'group'},{arn:'role'},{name:'worker'},isDevelopmentDomain?undefined:{jobAlert:{arn:'job-alert-arn'}},prepares(isDevelopmentDomain?'development':'production',setting));
  expect(env.WAKA_JOB_ALERT_RELAY_ARN).toBe(!isDevelopmentDomain&&name==='backgroundWorker'?'job-alert-arn':undefined);
  expect(env.WAKA_DB_PREPARED_QUERIES).toBe(isDevelopmentDomain||setting!=='0'?'1':undefined);
  expect(env.WAKA_TURNSTILE_SECRET).toBe(challenge&&name==='api'?'SYNTHETIC_CHALLENGE_SECRET':undefined);
  expect(env.TIRO_API_KEY).toBe(challenge&&name==='api'?'SYNTHETIC_TIRO_SECRET':undefined);
  expect(env.APNS_KEY_P8).toBe(challenge&&name==='api'?'SYNTHETIC_APNS_SECRET':undefined);
  expect(env.FCM_SERVICE_ACCOUNT_JSON).toBe(challenge&&name==='api'?'SYNTHETIC_FCM_SECRET':undefined);
  expect(env.WAKA_SIGNUP_ADMISSION).toBe(name==='api'?(challenge?'turnstile':'off'):undefined);
  expect(env.WAKA_ENROLL_NEW_EMPTY_HUMAN_EMBEDDING_2).toBe(name==='api'?'1':undefined);
  expect(env.WAKA_EDGE_ORIGIN_LOCK).toBe(name==='api'?'1':undefined);
  expect(env.WAKA_TRUSTED_PROXY_HOPS).toBe(name==='api'?'1':undefined);
 }
 expect(initializer('runtimeEnvironment')).not.toContain('WAKA_DB_PREPARED_QUERIES');
 expect(initializer('principleRefresh')).not.toContain('WAKA_DB_PREPARED_QUERIES');
 expect(initializer('runtimeEnvironment')).not.toContain('WAKA_ENROLL_NEW_EMPTY_HUMAN_EMBEDDING_2');
 expect(initializer('principleRefresh')).not.toContain('WAKA_ENROLL_NEW_EMPTY_HUMAN_EMBEDDING_2');
 // A new opt-in elsewhere must be explicitly reviewed, never inherited.
 expect(source.match(/WAKA_DB_PREPARED_QUERIES:/g)).toHaveLength(2);
});

it('binds the owner-approved temporary dev key only to four production consumers and refuses its absence',()=>{
 const workflow=readFileSync(resolve(root,'.github/workflows/deploy.yml'),'utf8'),steps=workflow.split(/\n      - name: /).slice(1);
 const exposed=steps.filter(step=>step.includes('secrets.OPENAI_API_KEY_DEVELOPMENT'));
 expect(exposed.map(step=>step.split('\n')[0])).toEqual(['Validate deployment environment','Preview checked production infrastructure','Set production generation secret through stdin','Verify production runtime and cleanup wiring without secrets']);
 expect(workflow.match(/secrets\.OPENAI_API_KEY_DEVELOPMENT/g)).toHaveLength(4);
 expect(workflow).not.toContain('secrets.OPENAI_API_KEY_PRODUCTION');
 expect(workflow.slice(0,workflow.indexOf('\n    steps:'))).not.toContain('OPENAI_API_KEY');
 expect(workflow).not.toContain('secrets.OPENAI_API_KEY }}');
 expect(workflow).toContain('run: node scripts/set-generation-secret.mjs');
 const validation=steps.find(step=>step.startsWith('Validate deployment environment'))!,body=validation.split('        run: |\n')[1]!.split('\n').filter(line=>line.startsWith('          ')).map(line=>line.slice(10)).join('\n');
 const env=Object.fromEntries(['AWS_ACCESS_KEY_ID','AWS_SECRET_ACCESS_KEY','AWS_REGION','AUTH_GOOGLE_ID','AUTH_GOOGLE_SECRET','AUTH_SECRET','JWT_SECRET','DB_CONNECTION_URL','GEMINI_API_KEY','OPENROUTER_API_KEY','WAKA_DISCORD_WEBHOOK_URL'].map(name=>[name,'SYNTHETIC_PRIVATE_VALUE']));
 const missing=spawnSync('/bin/bash',['-c',body],{env,encoding:'utf8'});expect(missing.status).toBe(1);expect(missing.stderr).toContain('OPENAI_API_KEY');expect(missing.stdout+missing.stderr).not.toContain('SYNTHETIC_PRIVATE');
 expect(spawnSync('/bin/bash',['-c',body],{env:{...env,OPENAI_API_KEY:'SYNTHETIC_PRIVATE_VALUE'},encoding:'utf8'}).status).toBe(0);
 expect(spawnSync('/bin/bash',['-c',body],{env:{...env,OPENAI_API_KEY:'SYNTHETIC_PRIVATE_VALUE',WAKA_SIGNUP_ADMISSION:'turnstile'},encoding:'utf8'}).status).toBe(1);
 for(const operation of ['Preserve current heartbeat','Release legacy CloudFront','Set SST production secrets','Apply production database migrations','Deploy SST production stage'])expect(workflow.indexOf('Validate deployment environment')).toBeLessThan(workflow.indexOf(operation));
});

it('creates the challenge secret only for an explicitly configured supported stage',()=>{
 for(const stage of [false,true])for(const mode of ['off','closed','turnstile']){const names:string[]=[];class Secret{constructor(name:string){names.push(name);}}Function('isModelProfileStage','signupAdmissionMode','sst',`return (${initializer('turnstileSecret')});`)(stage,mode,{Secret});expect(names).toEqual(stage&&mode==='turnstile'?['TurnstileSecret']:[]);}
 expect(initializer('principleRefresh')).not.toContain('WAKA_TURNSTILE_SECRET');
});

it('propagates only a valid explicit production signup mode and preserves development defaults',()=>{
 const resolveMode=Function('process','$app',`const requestedSignupMode = ${initializer('requestedSignupMode')}; return (${initializer('signupAdmissionMode')});`);
 for(const [stage,requested,expected] of [
  ['production',undefined,'closed'],['production','invalid','closed'],['production','off','off'],
  ['production','closed','closed'],['production','turnstile','turnstile'],['development',undefined,'off'],
  ['development','turnstile','turnstile'],['dev','closed','closed'],
 ]) expect(resolveMode({env:{WAKA_SIGNUP_ADMISSION:requested}},{stage})).toBe(expected);
});

it('adds exactly one24th dev aggregate for signup-off and model/human-secret isolation including cleanup',async()=>{
 const {auditDevelopmentGpt}=await import(/* @vite-ignore */resolve(root,'scripts/dev-gpt-config-audit.mjs'));const base=auditFixture();expect(Object.keys(auditDevelopmentGpt(base).checks)).toHaveLength(24);
 for(const role of ['api','worker','principle','cleanup'])for(const patch of [{WAKA_TURNSTILE_SECRET:'SYNTHETIC_PRIVATE_HUMAN_KEY'},{WAKA_TURNSTILE_SITE_KEY:'synthetic-site'},{WAKA_SIGNUP_ADMISSION:'turnstile'}]){const f=auditFixture(),read=f.read;const report=auditDevelopmentGpt({...f,read:(args:string[])=>{const row=read(args);return args.at(-1)===role&&'Environment' in row?{...row,Environment:{Variables:{...row.Environment!.Variables,...patch}}}:row;}});expect(report.passed).toBe(false);expect(report.checks.signupAdmissionIsolated).toBe(false);expect(JSON.stringify(report)).not.toContain('SYNTHETIC_PRIVATE');}
});

it('scopes configured production human-verification credentials to preflight, preview, stdin setup and audit',async()=>{
 const workflow=readFileSync(resolve(root,'.github/workflows/deploy.yml'),'utf8'),steps=workflow.split(/\n      - name: /).slice(1);
 expect(steps.filter(s=>s.includes('secrets.TURNSTILE_SECRET_PRODUCTION')).map(s=>s.split('\n')[0])).toEqual(['Validate deployment environment','Preview checked production infrastructure','Set production signup secret through stdin','Verify production runtime and cleanup wiring without secrets']);
 expect(workflow.slice(0,workflow.indexOf('\n    steps:'))).not.toContain('TURNSTILE_SECRET_PRODUCTION');
 const body=steps.find(s=>s.startsWith('Validate deployment environment'))!.split('        run: |\n')[1]!.split('\n').filter(line=>line.startsWith('          ')).map(line=>line.slice(10)).join('\n');
 const env=Object.fromEntries(['AWS_ACCESS_KEY_ID','AWS_SECRET_ACCESS_KEY','AWS_REGION','AUTH_GOOGLE_ID','AUTH_GOOGLE_SECRET','AUTH_SECRET','JWT_SECRET','DB_CONNECTION_URL','GEMINI_API_KEY','OPENROUTER_API_KEY','OPENAI_API_KEY','WAKA_DISCORD_WEBHOOK_URL'].map(name=>[name,'SYNTHETIC_PRIVATE_VALUE']));
 const run=(patch:Record<string,string>)=>spawnSync('/bin/bash',['-c',body],{env:{...env,...patch},encoding:'utf8'});
 expect(run({WAKA_SIGNUP_ADMISSION:'closed'}).status).toBe(0);expect(run({WAKA_SIGNUP_ADMISSION:'off'}).status).toBe(0);
 expect(run({WAKA_SIGNUP_ADMISSION:'invalid'}).status).toBe(1);
 const configured={WAKA_SIGNUP_ADMISSION:'turnstile',WAKA_TURNSTILE_SITE_KEY:'synthetic-public-site',WAKA_TURNSTILE_SECRET:'SYNTHETIC_PRIVATE_HUMAN_SECRET'};expect(run(configured).status).toBe(0);
 for(const patch of [{WAKA_TURNSTILE_SECRET:''},{WAKA_TURNSTILE_SITE_KEY:''},{WAKA_TURNSTILE_SECRET:'1x0000000000000000000000000000000AA'},{WAKA_TURNSTILE_SITE_KEY:'space not allowed'}]){const r=run({...configured,...patch});expect(r.status).toBe(1);expect(r.stdout+r.stderr).not.toContain('SYNTHETIC_PRIVATE');}
 const {setTurnstileSecret}=await import(/* @vite-ignore */resolve(root,'scripts/set-openai-secret.mjs'));let input='';const child=Object.assign(new EventEmitter(),{stdin:new PassThrough(),stdout:new PassThrough(),stderr:new PassThrough()});child.stdin.on('data',b=>input+=String(b));child.stdin.on('finish',()=>queueMicrotask(()=>child.emit('close',0)));const launch=vi.fn(()=>child);
 for(const name of ['WAKA_TURNSTILE_SECRET','TURNSTILE_SECRET_PRODUCTION','SST_SECRET_TurnstileSecret'])vi.stubEnv(name,configured.WAKA_TURNSTILE_SECRET);
 expect((await setTurnstileSecret({key:configured.WAKA_TURNSTILE_SECRET,stage:'production',launch})).secret).toBe('TurnstileSecret');expect(input).toBe(configured.WAKA_TURNSTILE_SECRET);
 const [,args,options]=launch.mock.calls[0] as unknown as [string,string[],any];expect(args).toEqual(['sst','secret','set','TurnstileSecret','--stage','production']);expect(JSON.stringify(args)).not.toContain('SYNTHETIC_PRIVATE');for(const name of ['WAKA_TURNSTILE_SECRET','TURNSTILE_SECRET_PRODUCTION','SST_SECRET_TurnstileSecret'])expect(options.env).not.toHaveProperty(name);
 const refused=vi.fn();await expect(setTurnstileSecret({key:'1x0000000000000000000000000000000AA',stage:'production',launch:refused})).rejects.toThrow('missing or malformed');expect(refused).not.toHaveBeenCalled();
});

it('verifies Claude bindings and task pins for every development model consumer',async()=>{
 const {hostedModelProfile}=await import(/* @vite-ignore */resolve(root,'infra/hosted-generation.mjs'));
 const {auditDevelopmentGpt}=await import(/* @vite-ignore */resolve(root,'scripts/dev-gpt-config-audit.mjs'));
 const f=auditFixture();
 Object.assign(f.expected,{provider:'anthropic',anthropic:'PRIVATE_CLAUDE'});
 Object.assign(f.env,hostedModelProfile('anthropic'),{OPENAI_API_KEY:undefined,ANTHROPIC_API_KEY:'PRIVATE_CLAUDE'});
 const report=auditDevelopmentGpt(f);
 expect(report.passed).toBe(true);
 for(const role of ['api','worker','principleRefresh']) expect(report.checks[role+'AnthropicKey']).toBe(true);
 f.env.WAKA_MODEL_SYNTHESIZE='claude-sonnet-5-6';
 expect(auditDevelopmentGpt(f).passed).toBe(false);
 f.env.WAKA_MODEL_SYNTHESIZE='claude-opus-5-6';
 f.env.WAKA_MODEL_CHAT='wrong';
 expect(auditDevelopmentGpt(f).passed).toBe(false);
});
