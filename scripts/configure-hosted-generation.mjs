// Run for one stage at a time, before its normal checked deployment.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { projectEnvPath } from './project-env.mjs';
import { parseEnv } from 'node:util';

const repository = 'waka-eng/waka';
const checkoutRoot = fileURLToPath(new URL('../', import.meta.url));

function github(args, input) {
  const result = spawnSync('gh', args, {
    input,
    stdio: ['pipe', 'ignore', 'ignore'],
    timeout: 30000,
  });
  if (result.error || result.status !== 0) {
    throw new Error('GitHub ' + args[0] + ' update failed. Check gh authentication and stage permissions.');
  }
}

export function configureHostedGeneration(stage, provider, { file, run = github } = {}) {
  if (!['development', 'production'].includes(stage) || !['anthropic', 'openai'].includes(provider)) {
    throw new Error('Usage: node scripts/configure-hosted-generation.mjs development|production anthropic|openai');
  }
  const suffix = stage.toUpperCase();
  const scope = ['--repo', repository];
  if (stage === 'production') scope.push('--env', 'production');
  if (provider === 'anthropic') {
    const { ANTHROPIC_API_KEY: key } = parseEnv(readFileSync(file ?? projectEnvPath(checkoutRoot), 'utf8'));
    if (!key || key.length > 4096 || !/^sk-ant-[\x21-\x7e]+$/.test(key)) {
      throw new Error('Enter a Claude API key in the project-root .env file.');
    }
    // Write the credential first. Failure must never enable an unconfigured provider.
    run(['secret', 'set', 'ANTHROPIC_API_KEY_' + suffix, ...scope], key);
  }
  run(['variable', 'set', 'WAKA_GENERATION_PROVIDER_' + suffix, '--body', provider, ...scope]);
  return { stage, provider };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    if (process.argv.length !== 4) throw new Error('Specify one stage and one provider.');
    const { stage, provider } = configureHostedGeneration(...process.argv.slice(2));
    console.log('Configured ' + provider + ' for the next ' + stage + ' deployment.');
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
