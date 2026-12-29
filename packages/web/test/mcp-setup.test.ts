/** WHAT THIS MOCKS, AND WHY (gate G6): nothing. The setup prompt is a pure
 * function of the profile, the client and the two addresses.
 *
 * REPLACES the cases on shell commands and on the key configuration file
 * (2026-12-29): no screen offered either, and both functions are gone. What
 * they guarded that still matters (where the archive comes from, which
 * namespace and folder a profile gets, a name that is shell or JSON) is held
 * here on the prompt, which is what a person copies. */
import { expect, it } from 'vitest';
import { mcpSetupPrompt, mcpPackageUrl } from '../src/lib/mcp-setup';

const profile = { id: 'agent-noah', name: "Noah's $(touch nope)" };
const options = { profile, apiUrl: 'https://dev.waka.im', client: 'codex' as const, scope: 'launch' as const };
const dataOf = (prompt: string) => JSON.parse(/```json\n([\s\S]*?)\n```/.exec(prompt)![1]!);

it('pins the setup prompt to the requested client, launch scope, endpoint, and profile', () => {
  const prompt = mcpSetupPrompt({ ...options, locale: 'en-US', authMethod: 'browser' });
  const data = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(prompt)![1]!);
  expect(data).toMatchObject({
    packageUrl: mcpPackageUrl(options.apiUrl), minimumNodeVersion: 20, apiUrl: options.apiUrl,
    profileId: profile.id, profileName: profile.name, serverName: 'waka-agent-noah',
    client: 'Codex', scope: 'one Codex CLI launch only', persistConfiguration: false, deviceLabel: `Codex · ${profile.name}`,
  });
  expect(data.server).toEqual({ command: 'npx', args: ['--yes', '--package', mcpPackageUrl(options.apiUrl), 'waka-mcp'] });
  expect(data.login.args).toContain('waka-login');
  expect(prompt).not.toContain('https://github.com/waka-eng');
  expect(prompt).toContain('~/.waka/profiles/agent-noah');
  expect(prompt).toContain('waka_verify_connection');
  expect(prompt).toContain('Do not save, edit, or delete any memory');
});

it('provides a Korean key setup prompt without requesting a key in chat', () => {
  const prompt = mcpSetupPrompt({ ...options, apiUrl: 'https://waka.im', scope: 'user', locale: 'ko-KR', authMethod: 'key' });
  expect(prompt).toContain(mcpPackageUrl('https://waka.im'));
  expect(prompt).toContain('키를 채팅에 붙여 넣으라고 요청하거나 출력하지 마세요.');
  expect(prompt).toContain('"profileId": "agent-noah"');
  expect(prompt).toContain('WAKA_HOME');
  expect(prompt).toContain('/REPLACE_WITH_YOUR_HOME/.waka/production/key-only/profiles/agent-noah');
});

it('downloads from the public web origin when the API is hosted separately', () => {
  const apiUrl = 'https://api.example.test', packageOrigin = 'https://dev.waka.im';
  const data = dataOf(mcpSetupPrompt({ ...options, apiUrl, packageOrigin, locale: 'en-US', authMethod: 'browser' }));
  expect(data.packageUrl).toBe(mcpPackageUrl(packageOrigin));
  expect(data.server).toEqual({ command: 'npx', args: ['--yes', '--package', mcpPackageUrl(packageOrigin), 'waka-mcp'] });
  expect(data.login.args).toEqual(['--yes', '--package', mcpPackageUrl(packageOrigin), 'waka-login', apiUrl, '--profile', profile.id, '--device', `Codex · ${profile.name}`]);
  expect(data.apiUrl).toBe(apiUrl);
});

it('makes API-key installation project-scoped for both supported clients', () => {
  for(const client of ['codex','claude'] as const){
    const prompt=mcpSetupPrompt({...options,client,scope:'project',locale:'en-US',authMethod:'key'});
    expect(prompt).toContain('current project only');
    expect(prompt).not.toContain('user configuration across sessions');
  }
});

it('operational read-only setup names both backend capability and client mode without credentials',()=>{
  const prompt=mcpSetupPrompt({...options,locale:'en-US',authMethod:'key',memoryAccess:'read_only'});
  expect(prompt).toContain('read_only');expect(prompt).toContain('WAKA_MCP_MODE');
  expect(dataOf(prompt)).toMatchObject({ requiredKeyAccess: 'read_only', serverEnvironment: { WAKA_MCP_MODE: 'read_only' } });
});

it('keeps production and development with the same profile in separate entries and credential homes', () => {
  const prod = { ...options, apiUrl: 'https://waka.im' };
  const dev = mcpSetupPrompt({ ...options, locale: 'en-US', authMethod: 'key' });
  expect(dataOf(dev).serverName).toBe('waka-agent-noah');
  expect(dataOf(dev).serverEnvironment).toBeUndefined();
  expect(dev).not.toContain('key-only');
  for (const authMethod of ['browser', 'key'] as const) {
    const prompt = mcpSetupPrompt({ ...prod, locale: 'en-US', authMethod, memoryAccess: 'read_only' });
    const data = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(prompt)![1]!);
    const home = `/REPLACE_WITH_YOUR_HOME/.waka/production/${authMethod === 'key' ? 'key-only/' : ''}profiles/agent-noah`;
    expect(data.serverName).toBe('waka-production-agent-noah');
    expect(data.serverEnvironment).toEqual({ WAKA_HOME: home, WAKA_MCP_MODE: 'read_only' });
    if (authMethod === 'browser') expect(data.login.env).toEqual({ WAKA_HOME: home });
    else expect(data.login).toBeUndefined();
    expect(prompt).toContain('Preserve existing MCP entries and credential files');
  }
});

it('chooses the production namespace by parsed API origin, never the archive origin or a lookalike host', () => {
  const at = (apiUrl: string, packageOrigin: string) => dataOf(mcpSetupPrompt({ ...options, apiUrl, packageOrigin, locale: 'en-US', authMethod: 'key' }));
  expect(at('https://waka.im/', 'https://dev.waka.im').serverName).toBe('waka-production-agent-noah');
  for (const apiUrl of ['https://dev.waka.im', 'https://api.example.test', 'https://waka.im.example.test', 'http://waka.im']) {
    const data = at(apiUrl, 'https://waka.im');
    expect(data.serverName).toBe('waka-agent-noah');
    expect(data.serverEnvironment).toBeUndefined();
  }
});
