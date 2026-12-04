import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifyPreviewFailure } from './production-preview-diagnostics.mjs';

const providers = {
  openai: { label: 'OpenAI', secret: 'OpenAiApiKey', variable: 'OPENAI_API_KEY' },
  anthropic: { label: 'Anthropic', secret: 'AnthropicApiKey', variable: 'ANTHROPIC_API_KEY' },
};

function selectProvider(name) {
  if (!Object.hasOwn(providers, name)) throw new Error('Unsupported generation provider');
  return providers[name];
}

// SST reads the key through stdin. Its arguments, child environment and
// diagnostics can all be visible outside the process.
async function setGenerationSecret({ key, stage, provider, launch = spawn }) {
  const { label, secret } = selectProvider(provider);
  if (!['development', 'dev', 'production'].includes(stage)) {
    throw new Error(label + ' secret setter requires an explicit development/dev/production stage');
  }
  if (typeof key !== 'string' || !key.length || key.length > 4096 || key !== key.trim() || /[\r\n\0]/.test(key)) {
    throw new Error(label + ' key is missing or malformed');
  }
  const env = { ...process.env };
  for (const { secret, variable } of Object.values(providers)) {
    for (const name of [variable, variable + '_DEVELOPMENT', variable + '_PRODUCTION', 'SST_SECRET_' + secret]) {
      delete env[name];
    }
  }
  for (const name of ['WAKA_TURNSTILE_SECRET', 'TURNSTILE_SECRET_PRODUCTION', 'SST_SECRET_TurnstileSecret']) delete env[name];

  let child;
  const startError = () => new Error(label + ' secret setup: child_start_failed');
  try {
    child = launch('pnpm', ['sst', 'secret', 'set', secret, '--stage', stage], {
      env, stdio: ['pipe', 'pipe', 'pipe'], timeout: 120000,
    });
  } catch {
    throw startError();
  }
  let diagnostic = '';
  const drain = chunk => {
    if (diagnostic.length < 65536) diagnostic += String(chunk).slice(0, 65536 - diagnostic.length);
  };
  child.stdout?.on('data', drain);
  child.stderr?.on('data', drain);
  const finished = new Promise((accept, reject) => {
    child.once('error', () => reject(startError()));
    child.once('close', code => {
      if (code === 0) return accept();
      const classes = classifyPreviewFailure(diagnostic).categories.join(',') || 'unknown';
      const exit = Number.isInteger(code) ? code : 'terminated';
      reject(new Error(label + ' secret setup: child_exit=' + exit + ' categories=' + classes +
        '. Check the explicit stage, credential and SST access.'));
    });
  });
  child.stdin.on('error', () => {});
  child.stdin.end(key);
  await finished;
  return { stage, secret, passed: true, credentialInArgv: false };
}

export const setOpenAiSecret = input => setGenerationSecret({ ...input, provider: 'openai' });
export const setAnthropicSecret = input => setGenerationSecret({ ...input, provider: 'anthropic' });

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.length !== 2) throw new Error('Secret setup: unsupported operation');
    const provider = process.env.WAKA_GENERATION_PROVIDER ?? 'openai';
    const key = process.env[selectProvider(provider).variable];
    console.log(JSON.stringify(await setGenerationSecret({ provider, key, stage: process.env.SST_STAGE })));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
