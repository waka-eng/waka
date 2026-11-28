/** WHAT THIS MOCKS, AND WHY: the local launcher's external commands (`pnpm`,
 * `lsof`, and `sleep`) are small fixture processes so the real Bash launcher
 * and Node preload can be exercised without a server, database, or build. */
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, it } from "vitest";

const root = fileURLToPath(new URL("../../..", import.meta.url));
const fixtures: string[] = [];
const rootEnv = [
  "ANTHROPIC_API_KEY=synthetic-root-key",
  "DB_CONNECTION_URL=synthetic-root-db",
  "WAKA_GENERATION_PROVIDER=anthropic",
  "VITE_API_URL=synthetic-root-web",
  "OPENAI_API_KEY=synthetic-unrelated-key",
].join("\n");
afterEach(() => {
  for (const folder of fixtures.splice(0)) rmSync(folder, { recursive: true, force: true });
});

function fixture(localEnv: string, primaryEnv: string | null = rootEnv) {
  const folder = mkdtempSync(join(tmpdir(), "waka-local-claude-"));
  fixtures.push(folder);
  mkdirSync(join(folder, "scripts"));
  mkdirSync(join(folder, "bin"));
  for (const name of ["local-claude-env.mjs", "project-env.mjs", "dev-local.sh"]) {
    copyFileSync(join(root, "scripts", name), join(folder, "scripts", name));
  }
  symlinkSync(join(root, "node_modules"), join(folder, "node_modules"), "dir");
  if (primaryEnv !== null) writeFileSync(join(folder, ".env"), primaryEnv, {mode: 0o600});
  writeFileSync(join(folder, ".env.local"), localEnv, {mode: 0o600});
  return folder;
}

it.each([
  {name: "fills a blank local key from the primary file", provider:"anthropic", localKey:"", expected:"synthetic-root-key"},
  {name: "honors an explicit shell key", provider:"anthropic", shell:"synthetic-shell-key", localKey:"synthetic-local-key", expected:"synthetic-shell-key"},
  {name: "honors a nonblank local key when the shell value is blank", provider:"anthropic", shell:"  ", localKey:"synthetic-local-key", expected:"synthetic-local-key"},
  {name: "leaves the key absent when the primary file is missing", provider:"anthropic", localKey:"", missing:true, expected:null},
  {name: "leaves the normal provider alone even when root requests Claude", localKey:"", expected:null},
  {name: "does not load the root key for explicit OpenAI", provider:"openai", localKey:"", expected:null},
])("$name", ({provider, shell, localKey, expected, missing}) => {
  const folder = fixture(`ANTHROPIC_API_KEY=${localKey}`, missing ? null : rootEnv);
  const env = {
    PATH: process.env.PATH,
    WAKA_API_DOTENV_PATH: join(folder, ".env.local"),
    ...(provider ? { WAKA_GENERATION_PROVIDER: provider } : {}),
    ...(shell !== undefined ? { ANTHROPIC_API_KEY: shell } : {}),
  };
  const output = execFileSync(process.execPath, [
    "--import", join(folder, "scripts/local-claude-env.mjs"),
    "-e", `
      const { env } = process;
      const allowed = !['DB_CONNECTION_URL','OPENAI_API_KEY','VITE_API_URL'].some(key => Object.hasOwn(env, key));
      console.log(JSON.stringify({ key: (env.ANTHROPIC_API_KEY ?? null) === ${JSON.stringify(expected)},
        provider: (env.WAKA_GENERATION_PROVIDER ?? null) === ${JSON.stringify(provider ?? null)}, allowed }));
    `,
  ], { cwd: folder, env, encoding: "utf8" });
  expect(JSON.parse(output)).toEqual({key:true,provider:true,allowed:true});
});

it.each([false, true])("passes the key to the API and nightly while scrubbing the web process (shell override = %s)", shell => {
  const folder = fixture("ANTHROPIC_API_KEY=\nWAKA_GENERATION_PROVIDER=anthropic\nDB_CONNECTION_URL=synthetic-local-db\n");
  for (const name of ["lsof", "sleep"]) {
    writeFileSync(join(folder, "bin", name), `#!/bin/sh\nexit ${name === "lsof" ? 1 : 0}\n`, {mode: 0o700});
  }
  writeFileSync(join(folder, "bin", "pnpm"), `#!/usr/bin/env node
const { appendFileSync, readFileSync } = require('node:fs');
const { execFileSync } = require('node:child_process');
const args = process.argv.slice(2);
const path = 'observed.ndjson';
const record = value => appendFileSync(path, JSON.stringify(value) + '\\n');
if (args[1] === '@waka/web') {
  record({role: args.includes('--watch') ? 'watch' : 'web', keyPresent: Object.hasOwn(process.env, 'ANTHROPIC_API_KEY')});
  process.exit(0);
}
if (args[1] !== '@waka/api' || args[3] !== 'tsx') process.exit(2);
const role = args.at(-1) === 'src/nightly-local.ts' ? 'nightly' : 'api';
const preload = args[args.indexOf('--import') + 1];
if (!preload.endsWith('/scripts/local-claude-env.mjs')) process.exit(3);
const check = \`
const {env} = process;
console.log(JSON.stringify({role: \${JSON.stringify(role)},
  key: env.ANTHROPIC_API_KEY === '${shell ? "synthetic-shell-key" : "synthetic-root-key"}',
  db: env.DB_CONNECTION_URL === 'synthetic-local-db',
  provider: env.WAKA_GENERATION_PROVIDER === 'anthropic',
  unrelated: Object.hasOwn(env, 'OPENAI_API_KEY')
}));
\`;
record(JSON.parse(execFileSync(process.execPath, ['--import', preload, '-e', check], {encoding:'utf8'})));
if (role === 'api') {
  const until = Date.now() + 2500;
  const tick = setInterval(() => {
    const content = readFileSync(path, 'utf8');
    if (content.includes('"role":"nightly"') && content.includes('"role":"watch"')) clearInterval(tick);
    else if (Date.now() >= until) process.exit(4);
  }, 15);
}
`, {mode: 0o700});
  const output = execFileSync("bash", ["scripts/dev-local.sh"], {
    cwd: folder,
    env: {
      PATH: `${join(folder, "bin")}:${process.env.PATH}`,
      WAKA_NO_LOCAL_S3: "1",
      WAKA_LOCAL_PORT: "0",
      ...(shell ? { ANTHROPIC_API_KEY: "synthetic-shell-key" } : {}),
    },
    encoding: "utf8",
    timeout: 7000,
  });
  const rows = readFileSync(join(folder, "observed.ndjson"), "utf8").trim().split("\n").map(line => JSON.parse(line));
  expect(rows).toHaveLength(4);
  expect(rows).toEqual(expect.arrayContaining([
    {role:"web",keyPresent:false},{role:"watch",keyPresent:false},
    {role:"api",key:true,db:true,provider:true,unrelated:false},
    {role:"nightly",key:true,db:true,provider:true,unrelated:false},
  ]));
  expect(output).not.toMatch(/synthetic-(shell|root)-key/);
});
