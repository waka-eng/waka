/** Execute the operator and runner boundaries with disposable credentials. */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { expect, it, vi } from 'vitest';
import { hostedModelProfile, generationKeyMatches } from '../../../infra/hosted-generation.mjs';
import { configureHostedGeneration } from '../../../scripts/configure-hosted-generation.mjs';

const root = resolve(__dirname, '../../..');
const tooling = createRequire(import.meta.url);
const vitest = createRequire(tooling.resolve('vitest/package.json'));
const {parse} = createRequire(vitest.resolve('vite/package.json'))('yaml');
const key = 'sk-ant-not-a-real-key';

it.each(['development', 'production'])('selects Claude only after saving the key for %s', stage => {
  const dir = mkdtempSync(resolve(tmpdir(), 'waka-claude-test-'));
  const file = resolve(dir, 'claude.env');
  try {
    const run = vi.fn();
    writeFileSync(file, 'ANTHROPIC_API_KEY=\n');
    expect(() => configureHostedGeneration(stage, 'anthropic', { file, run })).toThrow();
    expect(run).not.toHaveBeenCalled();
    writeFileSync(file, 'ANTHROPIC_API_KEY=' + key + '\n');
    const options = { file, run };
    const scope = ['--repo', 'waka-eng/waka', ...(stage === 'production' ? ['--env', 'production'] : [])];
    expect(configureHostedGeneration(stage, 'anthropic', options)).toEqual({stage, provider: 'anthropic'});
    expect(run.mock.calls).toEqual([
      [['secret', 'set', 'ANTHROPIC_API_KEY_' + stage.toUpperCase(), ...scope], key],
      [['variable', 'set', 'WAKA_GENERATION_PROVIDER_' + stage.toUpperCase(), '--body', 'anthropic', ...scope]],
    ]);
    run.mockReset().mockImplementationOnce(() => { throw Error('secret write failed'); });
    expect(() => configureHostedGeneration(stage, 'anthropic', options)).toThrow('secret write failed');
    expect(run).toHaveBeenCalledTimes(1);
    run.mockReset();
    configureHostedGeneration(stage, 'openai', { file: resolve(dir,'absent'), run });
    expect(run.mock.calls).toEqual([[['variable','set','WAKA_GENERATION_PROVIDER_'+stage.toUpperCase(),'--body','openai',...scope]]]);
  } finally { rmSync(dir, { recursive: true }); }
});

it('keeps the two hosted profiles exclusive, including linked secrets', () => {
  expect(hostedModelProfile().WAKA_GENERATION_PROVIDER).toBe('openai');
  expect(() => hostedModelProfile('unexpected')).toThrow();
  const profile = hostedModelProfile('anthropic');
  expect(profile.WAKA_AUDIO_PROVIDER).toBe('openrouter');
  for (const [name, pin] of Object.entries(profile)) {
    if (name.startsWith('WAKA_MODEL_')) expect(pin).toBe(profile.WAKA_ANTHROPIC_MODEL);
  }
  const expected = { provider: 'anthropic', anthropic: key, openAi: 'old' };
  expect(generationKeyMatches({ANTHROPIC_API_KEY: key}, expected)).toBe(true);
  for (const deployed of [{OPENAI_API_KEY:'old'}, {ANTHROPIC_API_KEY:key,OPENAI_API_KEY:'old'},
    {ANTHROPIC_API_KEY:key,SST_RESOURCE_OpenAiApiKey:'old'}, {ANTHROPIC_API_KEY:'wrong'}]) {
    expect(generationKeyMatches(deployed, expected)).toBe(false);
  }
});

it.each(['development', 'production'])('exercises %s workflow preflight with each credential independently', stage => {
  const dev = stage === 'development', suffix=stage.toUpperCase();
  const yaml = parse(readFileSync(resolve(root,'.github/workflows',dev?'deploy-dev.yml':'deploy.yml'),'utf8'));
  const job=yaml.jobs.deploy, env=dev?yaml.env:job.env;
  expect(env.WAKA_GENERATION_PROVIDER).toContain('vars.WAKA_GENERATION_PROVIDER_'+suffix);
  const pre=job.steps.find((s:any)=>s.name===(dev?'Validate AWS deployment credentials':'Validate deployment environment'));
  const secrets=Object.fromEntries(Object.keys(pre.env).filter(k=>!['OPENAI_API_KEY','ANTHROPIC_API_KEY','WAKA_TURNSTILE_SECRET'].includes(k)).map(k=>[k,'synthetic']));
  const run=(provider:string,keys:Record<string,string>)=>spawnSync('/bin/bash',['-c',pre.run],{env:{...secrets,AWS_REGION:'test',WAKA_GENERATION_PROVIDER:provider,...keys},encoding:'utf8'});
  expect(run('anthropic',{ANTHROPIC_API_KEY:key}).status).toBe(0);
  const refused=run('anthropic',{OPENAI_API_KEY:'private-old-key'});
  expect(refused.status).toBe(1);expect(refused.stderr).toContain('ANTHROPIC_API_KEY');expect(refused.stderr).not.toContain('private-old-key');
  expect(run('openai',{ANTHROPIC_API_KEY:key}).status).toBe(1);
  expect(run('unknown',{OPENAI_API_KEY:'synthetic',ANTHROPIC_API_KEY:key}).status).toBe(1);
  const exposed=job.steps.filter((s:any)=>JSON.stringify(s.env??{}).includes('secrets.ANTHROPIC_API_KEY_'));
  expect(exposed.map((s:any)=>s.name)).toEqual([pre.name,...(dev?[]:['Preview checked production infrastructure']),
    'Set '+stage+' generation secret through stdin',dev?'Verify deployed chat configuration':'Verify production runtime and cleanup wiring without secrets']);
  for(const step of exposed){
    const entry=step.env.ANTHROPIC_API_KEY??step.env.SST_SECRET_AnthropicApiKey;
    expect(entry).toBe("${{ env.WAKA_GENERATION_PROVIDER == 'anthropic' && secrets.ANTHROPIC_API_KEY_"+suffix+" || '' }}");
    expect(step.env.OPENAI_API_KEY??step.env.SST_SECRET_OpenAiApiKey).toContain("env.WAKA_GENERATION_PROVIDER == 'openai'");
  }
});
