/** Execute the operator and runner boundaries with disposable credentials. */
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';
import { expect, it, vi } from 'vitest';
import { hostedModelProfile, generationKeyMatches } from '../../../infra/hosted-generation.mjs';
import { projectEnvPath } from '../../../scripts/project-env.mjs';
import { configureHostedGeneration } from '../../../scripts/configure-hosted-generation.mjs';

const root = resolve(__dirname, '../../..');
const tooling = createRequire(import.meta.url);
const vitest = createRequire(tooling.resolve('vitest/package.json'));
const {parse} = createRequire(vitest.resolve('vite/package.json'))('yaml');
const key = 'sk-ant-not-a-real-key';

it.each(['development', 'production'])('selects Claude only after saving the key for %s', stage => {
  const dir = mkdtempSync(resolve(tmpdir(), 'waka-claude-test-'));
  const file = resolve(dir, '.env');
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
  const openAi = hostedModelProfile();
  expect(openAi.WAKA_GENERATION_PROVIDER).toBe('openai');
  expect(() => hostedModelProfile('unexpected')).toThrow();
  const profile = hostedModelProfile('anthropic');
  expect(Object.keys(profile).sort()).toEqual(Object.keys(openAi).sort());
  expect(profile.WAKA_AUDIO_PROVIDER).toBe('openrouter');
  expect(profile).toMatchObject({
    WAKA_GENERATION_PROVIDER: 'anthropic',
    WAKA_MODEL_SYNTHESIZE: 'claude-opus-5-5',
    WAKA_MODEL_TOP_OF_MIND_REVIEW: 'claude-sonnet-5-5',
    WAKA_MODEL_PRINCIPLES: 'claude-sonnet-5-5',
    WAKA_MODEL_CHAT: 'claude-haiku-5-5',
    WAKA_MODEL_EXTRACT: 'claude-haiku-5-5',
    WAKA_MODEL_SUPPORT: 'claude-haiku-5-5',
    WAKA_MODEL_JUDGE: 'claude-haiku-5-5',
    WAKA_MODEL_REFLECT: 'claude-haiku-5-5',
    WAKA_MODEL_PRINCIPLE_JUDGE: 'claude-haiku-5-5',
    WAKA_MODEL_ROUTE: 'claude-haiku-5-5',
    WAKA_MODEL_IMAGE: 'claude-haiku-5-5',
  });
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

it('provisions from the primary project .env when invoked in a linked release checkout', () => {
  const temp = realpathSync(mkdtempSync(resolve(tmpdir(), 'waka-project-env-')));
  const primary = resolve(temp, 'WAKA project');
  const release = resolve(temp, 'release checkout');
  const bin = resolve(temp, 'bin');
  const receipt = resolve(temp, 'calls');
  try {
    mkdirSync(primary);
    mkdirSync(bin);
    const git = (...args: string[]) => execFileSync('git', ['-C', primary,
      '-c', 'user.name=WAKA Test', '-c', 'user.email=test@example.invalid',
      '-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgSign=false', ...args], {stdio:'ignore'});
    git('init', '-q');
    mkdirSync(resolve(primary, 'scripts'));
    for (const name of ['configure-hosted-generation.mjs', 'project-env.mjs']) {
      copyFileSync(resolve(root, 'scripts', name), resolve(primary, 'scripts', name));
    }
    git('add', 'scripts');
    git('commit', '-qm', 'fixture');
    git('worktree', 'add', '--detach', release);
    expect(projectEnvPath(primary)).toBe(resolve(primary, '.env'));
    expect(projectEnvPath(release)).toBe(resolve(primary, '.env'));

    writeFileSync(resolve(primary, '.env'), 'ANTHROPIC_API_KEY=' + key + '\nDB_CONNECTION_URL=private-db-fixture\n', {mode:0o600});
    writeFileSync(resolve(release, '.env'), 'ANTHROPIC_API_KEY=wrong-checkout\n');
    writeFileSync(resolve(bin, 'gh'), [
      '#!/bin/sh',
      'if [ "$1" = secret ]; then [ "$(cat)" = "sk-ant-not-a-real-key" ] || exit 1; fi',
      'echo "$1:$3" >> "$RECEIPT"',
    ].join('\n'), {mode:0o700});
    const env = {PATH:bin+':'+process.env.PATH, HOME:temp, RECEIPT:receipt};
    for (const stage of ['development', 'production']) {
      const run = spawnSync(process.execPath,
        [resolve(release,'scripts/configure-hosted-generation.mjs'),stage,'anthropic'],
        {cwd:temp,env,encoding:'utf8'});
      expect(run.status).toBe(0);
      expect(run.stdout + run.stderr).not.toMatch(/sk-ant-|private-db-fixture/);
    }
    expect(readFileSync(receipt,'utf8').trim().split('\n')).toEqual([
      'secret:ANTHROPIC_API_KEY_DEVELOPMENT', 'variable:WAKA_GENERATION_PROVIDER_DEVELOPMENT',
      'secret:ANTHROPIC_API_KEY_PRODUCTION', 'variable:WAKA_GENERATION_PROVIDER_PRODUCTION',
    ]);
  } finally { rmSync(temp, {recursive:true,force:true}); }
});
