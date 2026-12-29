import { formatMessage, type SupportedLocale } from './locales';
import distribution from './mcp-distribution.json';

export type McpClient = 'claude' | 'codex';
export type McpScope = 'user' | 'launch' | 'project';
export type McpAuthMethod = 'browser' | 'key';
export const mcpClientName = (client: McpClient) => client === 'codex' ? 'Codex' : 'Claude Code';
export const mcpPackageUrl = (origin: string) => new URL(`/downloads/${distribution.filename}`, origin).href;

/** Only the API origin selects a namespace; downloading an archive grants no identity. */
function connectionTarget(apiUrl: string, profileId: string) {
  let production = false;
  try { production = new URL(apiUrl).origin === 'https://waka.im'; } catch { /* Preserve custom/legacy targets. */ }
  const profilePath = encodeURIComponent(profileId);
  return {
    production,
    name: `waka-${production ? 'production-' : ''}${profileId}`,
    browserPath: `.waka/${production ? 'production/' : ''}profiles/${profilePath}`,
  };
}

type SetupTarget = {
  profile: { id: string; name: string; type?: 'human' | 'agent' }; apiUrl: string; client: McpClient; scope: McpScope;
  packageOrigin?: string; memoryAccess?: "read_capture" | "read_only";
};

/** A setup request, not a credential. Names remain quoted data and keys are never included. */
export function mcpSetupPrompt(options: SetupTarget & { locale: SupportedLocale; authMethod: McpAuthMethod }): string {
  const { profile, apiUrl, client, scope, locale, authMethod, packageOrigin = apiUrl } = options;
  const packageUrl = mcpPackageUrl(packageOrigin);
  const target = connectionTarget(apiUrl, profile.id);
  // MCP config env values are literal: neither ~ nor $HOME expands here.
  const home = `/REPLACE_WITH_YOUR_HOME/${authMethod === 'key' ? `.waka/production/key-only/profiles/${encodeURIComponent(profile.id)}` : target.browserPath}`;
  const serverEnvironment = {
    ...(target.production ? { WAKA_HOME: home } : {}),
    ...(options.memoryAccess === 'read_only' ? { WAKA_MCP_MODE: 'read_only' } : {}),
  };
  const args = ['--yes', '--package', packageUrl];
  const details = JSON.stringify({
    memoryAccess: options.memoryAccess ?? "read_capture",
    ...(options.memoryAccess === "read_only" ? { requiredKeyAccess: "read_only" } : {}),
    ...(Object.keys(serverEnvironment).length ? { serverEnvironment } : {}),
    packageUrl, packageVersion: distribution.version, minimumNodeVersion: 20,
    apiUrl, profileId: profile.id, profileName: profile.name, serverName: target.name,
    ...(profile.type ? { profileType: profile.type } : {}),
    client: mcpClientName(client),
    scope: scope === 'project' ? 'current project only' : client === 'codex' && scope === 'launch' ? 'one Codex CLI launch only' : 'user configuration across sessions',
    persistConfiguration: client !== 'codex' || scope !== 'launch',
    deviceLabel: `${mcpClientName(client)} · ${profile.name}`,
    server: { command: 'npx', args: [...args, 'waka-mcp'] },
    ...(authMethod === 'browser' ? { login: { command: 'npx', args: [...args, 'waka-login', apiUrl,
      '--profile', profile.id, '--device', `${mcpClientName(client)} · ${profile.name}`],
      ...(target.production ? { env: { WAKA_HOME: home } } : {}) } } : {}),
  }, null, 2);
  const auth = formatMessage(locale, authMethod === 'key'
    ? profile.type === 'human' ? 'profileMcpPromptPersonalKeyAuth' : 'profileMcpPromptKeyAuth'
    : 'profileMcpPromptBrowserAuth', {
    home: `~/${target.browserPath}`,
  });
  return formatMessage(locale, 'profileMcpSetupPrompt', { client: mcpClientName(client), details, auth });
}
