import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'dotenv';
import { projectEnvPath } from './project-env.mjs';

function keyFromFile(path) {
  if (!path) return undefined;
  try {
    return parse(readFileSync(path)).ANTHROPIC_API_KEY?.trim() || undefined;
  } catch (error) {
    if (error?.code === 'ENOENT') return undefined;
    throw new Error('Could not read the local Claude credential file');
  }
}

// Preloaded only by the local API and nightly processes. Their normal
// dotenv loader still owns the rest of the environment.
if (process.env.WAKA_GENERATION_PROVIDER?.trim() === 'anthropic' && !process.env.ANTHROPIC_API_KEY?.trim()) {
  const checkoutRoot = fileURLToPath(new URL('../', import.meta.url));
  const key = keyFromFile(process.env.WAKA_API_DOTENV_PATH) ?? keyFromFile(projectEnvPath(checkoutRoot));
  if (key) process.env.ANTHROPIC_API_KEY = key;
}
