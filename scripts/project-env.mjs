import { execFileSync } from 'node:child_process';
import { lstatSync } from 'node:fs';
import { join, resolve } from 'node:path';

/** Linked release worktrees share the primary WAKA checkout's private .env. */
export function projectEnvPath(checkoutRoot) {
  const root = resolve(checkoutRoot);
  if (!lstatSync(join(root, '.git'), { throwIfNoEntry: false })?.isFile()) {
    return join(root, '.env');
  }
  // Porcelain with NUL separators also handles spaces and newlines in paths.
  const records = execFileSync('git', ['-C', root, 'worktree', 'list', '--porcelain', '-z'], {
    encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5000,
  });
  const first = records.split('\0\0', 1)[0].split('\0');
  if (first.includes('bare')) return join(root, '.env');
  if (!first[0].startsWith('worktree ')) throw new Error('Cannot locate the primary WAKA checkout.');
  return join(first[0].slice('worktree '.length), '.env');
}
