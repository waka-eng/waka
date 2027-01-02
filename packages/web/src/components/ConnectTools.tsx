/**
 * ═══ LET YOUR AI TOOLS KNOW YOU ═══
 *
 * One grouped list covering everyday AI apps (Claude, ChatGPT — works on web,
 * desktop, and phone) and coding tools (Claude Code, Cursor, Codex — one
 * command or click, global across projects), plus a manual personal-key option
 * for other tools.
 *
 * Every live OAuth connection and every live personal key stays visible with a
 * lit dot, its access level (Read only / Read & save), what it read, and an
 * inline two-step Disconnect. Every act here is a word in full ink with no box
 * (`waka-over-clear`), and no technical plumbing words ("MCP", "API key",
 * "OAuth") appear in visible labels.
 */
import { useCallback, useEffect, useState } from "react";

import { useAgainByItself } from "../lib/again-by-itself";
import { fetchOAuthGrants, revokeOAuthGrant, type ApiOAuthGrant } from "../lib/api/oauth";
import { createProfileKey, fetchProfileKeys, revokeProfileKey, type ApiProfileKey } from "../lib/api/profile-keys";
import { fetchMcpReads, type ApiMcpRead } from "../lib/api/sessions";
import { formatMessage, t, type MessageKey, type SupportedLocale } from "../lib/locales";
import { mcpClientName, mcpSetupPrompt, type McpClient } from "../lib/mcp-setup";
import { publicWebOrigin } from "../lib/public-origins";
import { dateWords } from "../lib/words";
import { McpCopyBlock } from "./McpCopyBlock";
import { SettingsWait } from "./SettingsFrame";

type GuidedToolId = "claude" | "chatgpt" | "claude-code" | "cursor" | "codex";

interface GuidedToolDef {
  id: GuidedToolId;
  name: string;
  /** True when the setup flow can be finished directly from a phone. */
  mobileReady: boolean;
  /** Legacy personal-key client identifier, when supported. */
  legacyClient?: McpClient;
  /** Short status line shown before the tool is connected. */
  statusKey: MessageKey;
}

const GUIDED_TOOLS: readonly GuidedToolDef[] = [
  { id: "claude", name: "Claude", mobileReady: true, statusKey: "connectStatusEveryday" },
  { id: "chatgpt", name: "ChatGPT", mobileReady: true, statusKey: "connectStatusWebApp" },
  { id: "claude-code", name: "Claude Code", mobileReady: false, legacyClient: "claude", statusKey: "connectNotConnected" },
  { id: "cursor", name: "Cursor", mobileReady: false, statusKey: "connectNotConnected" },
  { id: "codex", name: "Codex", mobileReady: false, legacyClient: "codex", statusKey: "connectNotConnected" },
];

type LiveConnection =
  | { kind: "oauth"; grant: ApiOAuthGrant }
  | { kind: "key"; key: ApiProfileKey };

export function remoteMcpUrl(): string {
  const origin = publicWebOrigin().replace(/\/$/, "");
  const fallback = typeof window !== "undefined" ? window.location.origin.replace(/\/$/, "") : "https://waka.im";
  return `${origin || fallback}/mcp`;
}

export function cursorInstallHref(mcpUrl: string): string {
  const config = JSON.stringify({ url: mcpUrl });
  const encoded = typeof btoa === "function" ? btoa(config) : "";
  return `cursor://anysphere.cursor-deeplink/mcp/install?name=waka&config=${encodeURIComponent(encoded)}`;
}

function grantMatchesTool(grant: ApiOAuthGrant, toolId: GuidedToolId): boolean {
  const name = grant.clientName.toLowerCase();
  const host = grant.clientHost.toLowerCase();
  switch (toolId) {
    case "claude-code":
      return name.includes("claude code") || name.includes("claude-code");
    case "claude":
      return (host === "claude.ai" || host.endsWith(".claude.ai") || (name.includes("claude") && !name.includes("code")));
    case "chatgpt":
      return host === "chatgpt.com" || host.endsWith(".chatgpt.com") || host.endsWith(".openai.com") || name.includes("chatgpt");
    case "cursor":
      return host === "cursor" || name.includes("cursor");
    case "codex":
      return name.includes("codex");
  }
}

function readsForConnection(reads: ApiMcpRead[], live: LiveConnection): ApiMcpRead[] {
  if (live.kind === "oauth") {
    return reads.filter((read) => !read.key.revoked && read.key.kind === "oauth" && read.key.label === live.grant.clientName);
  }
  return reads.filter((read) => {
    if (read.key.revoked || read.key.kind === "oauth") return false;
    return live.key.prefix && read.key.prefix ? read.key.prefix === live.key.prefix : read.key.label === live.key.label;
  });
}

export function ConnectTools({ locale, profile, onPhone = false }: {
  locale: SupportedLocale;
  /** On a phone: everyday mobile-ready connectors + any already-connected tool (never terminal-only steps). */
  onPhone?: boolean;
  profile: { id: string; name: string; type: "human" | "agent" };
}): JSX.Element | null {
  const say = (key: MessageKey) => t(locale, key);
  const [keys, setKeys] = useState<ApiProfileKey[] | null>(null);
  const [grants, setGrants] = useState<ApiOAuthGrant[]>([]);
  const [reads, setReads] = useState<ApiMcpRead[]>([]);
  const [failed, setFailed] = useState(false);
  const [openCard, setOpenCard] = useState<string | null>(null);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const [keyRows, grantRows, recent] = await Promise.all([
        fetchProfileKeys(profile),
        profile.type === "human" ? fetchOAuthGrants().catch(() => []) : Promise.resolve([]),
        fetchMcpReads(profile.id).catch(() => []),
      ]);
      setKeys(keyRows.filter((row) => !row.revokedAt));
      setGrants(grantRows.filter((row) => !row.revokedAt));
      setReads(recent);
    } catch {
      setFailed(true);
    }
  }, [profile]);

  useEffect(() => { void load(); }, [load]);
  useAgainByItself(failed, load);

  if (failed) {
    return (
      <p className="waka-account-failed" role="alert">
        {say("profilePersonalMcpLoadError")}{" "}
        <button type="button" className="waka-over-clear" onClick={() => void load()}>{say("worldRetry")}</button>
      </p>
    );
  }
  if (!keys) return <SettingsWait words={say("worldInspirationsLoad")} />;

  const mcpUrl = remoteMcpUrl();
  const claimedGrantIds = new Set<string>();
  const claimedKeyIds = new Set<string>();

  const guidedRows = GUIDED_TOOLS.map((def) => {
    const matchedGrant = grants.find((g) => !claimedGrantIds.has(g.id) && grantMatchesTool(g, def.id));
    if (matchedGrant) {
      claimedGrantIds.add(matchedGrant.id);
      return { def, live: { kind: "oauth", grant: matchedGrant } as LiveConnection };
    }
    const matchedKey = def.legacyClient
      ? keys.find((k) => !claimedKeyIds.has(k.id) && k.label === mcpClientName(def.legacyClient!))
      : undefined;
    if (matchedKey) {
      claimedKeyIds.add(matchedKey.id);
      return { def, live: { kind: "key", key: matchedKey } as LiveConnection };
    }
    return { def, live: null };
  }).filter(({ def, live }) => !onPhone || def.mobileReady || live !== null);

  const extraGrants = grants.filter((g) => !claimedGrantIds.has(g.id));
  const extraKeys = keys.filter((k) => !claimedKeyIds.has(k.id));

  return (
    <div className="waka-connect-tools">
      {guidedRows.map(({ def, live }) => (
        <ToolCard
          key={def.id}
          locale={locale}
          profile={profile}
          guided={def}
          name={def.name}
          mcpUrl={mcpUrl}
          live={live}
          reads={live ? readsForConnection(reads, live) : []}
          open={openCard === def.id}
          onToggle={() => setOpenCard((was) => (was === def.id ? null : def.id))}
          onChanged={() => void load()}
        />
      ))}

      {extraGrants.map((grant) => {
        const cardId = `oauth:${grant.id}`;
        const live: LiveConnection = { kind: "oauth", grant };
        return (
          <ToolCard
            key={cardId}
            locale={locale}
            profile={profile}
            guided={null}
            name={grant.clientName}
            mcpUrl={mcpUrl}
            live={live}
            reads={readsForConnection(reads, live)}
            open={openCard === cardId}
            onToggle={() => setOpenCard((was) => (was === cardId ? null : cardId))}
            onChanged={() => void load()}
          />
        );
      })}

      {extraKeys.map((row) => {
        const name = row.label || row.prefix;
        const live: LiveConnection = { kind: "key", key: row };
        return (
          <ToolCard
            key={row.id}
            locale={locale}
            profile={profile}
            guided={null}
            name={name}
            mcpUrl={mcpUrl}
            live={live}
            reads={readsForConnection(reads, live)}
            open={openCard === row.id}
            onToggle={() => setOpenCard((was) => (was === row.id ? null : row.id))}
            onChanged={() => void load()}
          />
        );
      })}

      {!onPhone ? (
        <OtherToolsCard
          locale={locale}
          profile={profile}
          mcpUrl={mcpUrl}
          open={openCard === "other-tools"}
          onToggle={() => setOpenCard((was) => (was === "other-tools" ? null : "other-tools"))}
          onChanged={() => void load()}
        />
      ) : null}
    </div>
  );
}

function ToolCard({ locale, profile, guided, name, mcpUrl, live, reads, open, onToggle, onChanged }: {
  locale: SupportedLocale;
  profile: { id: string; name: string; type: "human" | "agent" };
  guided: GuidedToolDef | null;
  name: string;
  mcpUrl: string;
  live: LiveConnection | null;
  reads: ApiMcpRead[];
  open: boolean;
  onToggle: () => void;
  onChanged: () => void;
}): JSX.Element {
  const say = (key: MessageKey) => t(locale, key);
  const now = Date.now();
  const lastUsedIso = live?.kind === "oauth" ? live.grant.lastUsedAt : live?.key.lastUsedAt;
  const lastRead = reads[0] ? Date.parse(reads[0].readAt) : lastUsedIso ? Date.parse(lastUsedIso) : null;
  const status = live
    ? lastRead
      ? formatMessage(locale, "connectLastRead", { when: dateWords(lastRead, now, locale) })
      : say("connectNotUsedYet")
    : say(guided?.statusKey ?? "connectNotConnected");

  return (
    <section className={`waka-connect-tool${live ? " waka-connect-tool--on" : ""}`} aria-label={name}>
      <button type="button" className="waka-connect-tool-head" aria-expanded={open} onClick={onToggle}>
        <span className="waka-connect-dot" aria-hidden="true" />
        <span className="waka-connect-tool-name">
          <span translate="no">{name}</span>
          <span className="waka-connect-tool-status">{status}</span>
        </span>
      </button>
      {open ? (
        live ? (
          <Connected
            locale={locale}
            profile={profile}
            live={live}
            reads={reads}
            guided={guided}
            mcpUrl={mcpUrl}
            onChanged={onChanged}
          />
        ) : guided ? (
          <GuidedSetup locale={locale} profile={profile} guided={guided} mcpUrl={mcpUrl} onChanged={onChanged} />
        ) : null
      ) : null}
    </section>
  );
}

/** Guided remote setup for each supported AI tool (plus optional personal-key fallback for CLI tools). */
function GuidedSetup({ locale, profile, guided, mcpUrl, onChanged }: {
  locale: SupportedLocale;
  profile: { id: string; name: string; type: "human" | "agent" };
  guided: GuidedToolDef;
  mcpUrl: string;
  onChanged: () => void;
}): JSX.Element {
  const say = (key: MessageKey) => t(locale, key);
  const [manualKeyMode, setManualKeyMode] = useState(false);

  if (manualKeyMode && guided.legacyClient) {
    return (
      <>
        <PersonalKeySteps locale={locale} profile={profile} tool={guided.legacyClient} name={guided.name} onChanged={onChanged} />
        <div className="waka-connect-fallback">
          <button type="button" className="waka-over-clear" onClick={() => setManualKeyMode(false)}>
            {say("connectUseBrowserSignIn")}
          </button>
        </div>
      </>
    );
  }

  if (guided.id === "claude") {
    return (
      <ol className="waka-connect-steps">
        <li>
          <span className="waka-connect-step-title">{say("connectStepCopyLink")}</span>
          <McpCopyBlock locale={locale} mode="full" text={mcpUrl} copyLabel={say("connectCopyLink")} />
        </li>
        <li>
          <span className="waka-connect-step-title">{say("connectClaudeStepOpen")}</span>
        </li>
        <li>
          <span className="waka-connect-step-title">{say("connectClaudeStepApprove")}</span>
        </li>
      </ol>
    );
  }

  if (guided.id === "chatgpt") {
    return (
      <ol className="waka-connect-steps">
        <li>
          <span className="waka-connect-step-title">{say("connectStepCopyLink")}</span>
          <McpCopyBlock locale={locale} mode="full" text={mcpUrl} copyLabel={say("connectCopyLink")} />
        </li>
        <li>
          <span className="waka-connect-step-title">{say("connectChatGptStepOpen")}</span>
        </li>
      </ol>
    );
  }

  if (guided.id === "cursor") {
    const snippet = JSON.stringify({ url: mcpUrl }, null, 2);
    return (
      <ol className="waka-connect-steps">
        <li>
          <span className="waka-connect-step-title">{say("connectCursorStepOpen")}</span>
          <a className="waka-over-clear waka-connect-link" href={cursorInstallHref(mcpUrl)}>
            {say("connectOpenCursor")}
          </a>
        </li>
        <li>
          <span className="waka-connect-step-title">{say("connectCursorStepManual")}</span>
          <McpCopyBlock locale={locale} mode="full" text={snippet} copyLabel={say("connectCopyConfig")} />
        </li>
      </ol>
    );
  }

  const command =
    guided.id === "claude-code"
      ? `claude mcp add --transport http --scope user waka ${mcpUrl}`
      : `codex mcp add waka --url ${mcpUrl}`;
  const signInStep = guided.id === "claude-code" ? say("connectClaudeCodeStepSignIn") : say("connectCodexStepSignIn");

  return (
    <>
      <ol className="waka-connect-steps">
        <li>
          <span className="waka-connect-step-title">{say("connectCliStepRun")}</span>
          <McpCopyBlock locale={locale} mode="full" text={command} copyLabel={say("connectCopyCommand")} />
        </li>
        <li>
          <span className="waka-connect-step-title">{signInStep}</span>
        </li>
      </ol>
      {guided.legacyClient ? (
        <div className="waka-connect-fallback">
          <button type="button" className="waka-over-clear" onClick={() => setManualKeyMode(true)}>
            {say("connectUsePersonalKey")}
          </button>
        </div>
      ) : null}
    </>
  );
}

/** Three steps, in plain words, in place (personal key fallback for Claude Code / Codex). */
function PersonalKeySteps({ locale, profile, tool, name, onChanged }: {
  locale: SupportedLocale;
  profile: { id: string; name: string; type: "human" | "agent" };
  tool: McpClient;
  name: string;
  onChanged: () => void;
}): JSX.Element {
  const say = (key: MessageKey) => t(locale, key);
  const [secret, setSecret] = useState<string | null>(null);
  const [allowSave, setAllowSave] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  const memoryAccess = allowSave ? "read_capture" : "read_only";
  const prompt = mcpSetupPrompt({
    locale,
    profile,
    client: tool,
    scope: "project",
    apiUrl: (import.meta.env.VITE_API_URL || window.location.origin).replace(/\/$/, ""),
    packageOrigin: publicWebOrigin(),
    authMethod: "key",
    memoryAccess,
  });

  const make = async () => {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      const key = await createProfileKey(profile, name, memoryAccess);
      /* A key the server says belongs to someone else is never shown. */
      if (key.profileId !== profile.id) throw new Error("Key bound to another profile");
      setSecret(key.secret);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ol className="waka-connect-steps">
      <li>
        <span className="waka-connect-step-title">{formatMessage(locale, "connectStepKey", { tool: name })}</span>
        {secret ? (
          <>
            <p className="waka-settings-note">{say("connectKeyShownOnce")}</p>
            <McpCopyBlock locale={locale} mode="full" text={secret} copyLabel={say("connectCopyKey")} />
          </>
        ) : (
          <>
            <label className="waka-connect-allow">
              <input type="checkbox" checked={allowSave} onChange={(event) => setAllowSave(event.currentTarget.checked)} />
              <span>{say("connectAllowSave")}</span>
            </label>
            <button type="button" className="waka-over-clear" disabled={busy} onClick={() => void make()}>
              {say("connectMakeKey")}
            </button>
            {error ? <p className="waka-account-failed" role="alert">{say("profileApiKeysCreateError")}</p> : null}
          </>
        )}
      </li>
      <li>
        <span className="waka-connect-step-title">{say("connectStepCopy")}</span>
        <McpCopyBlock
          locale={locale}
          mode="button"
          text={prompt}
          copyLabel={say("connectCopyMessage")}
          onCopied={() => setCopyFailed(false)}
          onCopyFailed={() => setCopyFailed(true)}
        />
        {copyFailed ? <McpCopyBlock locale={locale} prompt scrollable mode="text" text={prompt} /> : null}
      </li>
      <li>
        <span className="waka-connect-step-title">{formatMessage(locale, "connectStepPaste", { tool: name })}</span>
        {secret ? (
          <button type="button" className="waka-over-clear" onClick={onChanged}>
            {say("connectDone")}
          </button>
        ) : null}
      </li>
    </ol>
  );
}

/** Manual link + optional personal key for any other compatible client. */
function OtherToolsCard({ locale, profile, mcpUrl, open, onToggle, onChanged }: {
  locale: SupportedLocale;
  profile: { id: string; name: string; type: "human" | "agent" };
  mcpUrl: string;
  open: boolean;
  onToggle: () => void;
  onChanged: () => void;
}): JSX.Element {
  const say = (key: MessageKey) => t(locale, key);
  const [label, setLabel] = useState("");
  const [allowSave, setAllowSave] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);

  const make = async () => {
    if (busy) return;
    setBusy(true);
    setError(false);
    try {
      const cleanLabel = label.trim() || say("connectOtherTools");
      const key = await createProfileKey(profile, cleanLabel, allowSave ? "read_capture" : "read_only");
      if (key.profileId !== profile.id) throw new Error("Key bound to another profile");
      setSecret(key.secret);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="waka-connect-tool" aria-label={say("connectOtherTools")}>
      <button type="button" className="waka-connect-tool-head" aria-expanded={open} onClick={onToggle}>
        <span className="waka-connect-dot" aria-hidden="true" />
        <span className="waka-connect-tool-name">
          <span>{say("connectOtherTools")}</span>
          <span className="waka-connect-tool-status">{say("connectOtherToolsStatus")}</span>
        </span>
      </button>
      {open ? (
        <ol className="waka-connect-steps">
          <li>
            <span className="waka-connect-step-title">{say("connectOtherStepLink")}</span>
            <McpCopyBlock locale={locale} mode="full" text={mcpUrl} copyLabel={say("connectCopyLink")} />
          </li>
          <li>
            <span className="waka-connect-step-title">{say("connectOtherStepKey")}</span>
            {secret ? (
              <>
                <p className="waka-settings-note">{say("connectKeyShownOnce")}</p>
                <McpCopyBlock locale={locale} mode="full" text={secret} copyLabel={say("connectCopyKey")} />
                <button
                  type="button"
                  className="waka-over-clear"
                  onClick={() => {
                    setSecret(null);
                    setLabel("");
                    onChanged();
                  }}
                >
                  {say("connectDone")}
                </button>
              </>
            ) : (
              <>
                <label className="waka-connect-name-field">
                  <span className="sr-only">{say("connectOtherNameLabel")}</span>
                  <input
                    type="text"
                    className="waka-connect-input"
                    name="toolName"
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={80}
                    placeholder={say("connectOtherNamePlaceholder")}
                    value={label}
                    onChange={(event) => setLabel(event.currentTarget.value)}
                  />
                </label>
                <label className="waka-connect-allow">
                  <input type="checkbox" checked={allowSave} onChange={(event) => setAllowSave(event.currentTarget.checked)} />
                  <span>{say("connectAllowSave")}</span>
                </label>
                <button type="button" className="waka-over-clear" disabled={busy} onClick={() => void make()}>
                  {say("connectMakeKey")}
                </button>
                {error ? <p className="waka-account-failed" role="alert">{say("profileApiKeysCreateError")}</p> : null}
              </>
            )}
          </li>
        </ol>
      ) : null}
    </section>
  );
}

/** A connected tool (OAuth grant or personal key): its permission, what it read, and Disconnect. */
function Connected({ locale, profile, live, reads, guided, mcpUrl, onChanged }: {
  locale: SupportedLocale;
  profile: { id: string; name: string; type: "human" | "agent" };
  live: LiveConnection;
  reads: ApiMcpRead[];
  guided: GuidedToolDef | null;
  mcpUrl: string;
  onChanged: () => void;
}): JSX.Element {
  const say = (key: MessageKey) => t(locale, key);
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);
  const [showSteps, setShowSteps] = useState(false);
  const now = Date.now();

  const displayName = live.kind === "oauth" ? live.grant.clientName : live.key.label || live.key.prefix;
  const access = live.kind === "oauth" ? live.grant.access : live.key.access;
  const accessLabel = access === "read_only" ? say("connectAccessReadOnly") : say("connectAccessReadSave");
  const metaParts = [live.kind === "oauth" ? live.grant.clientHost : null, accessLabel].filter(Boolean);

  const disconnect = () => {
    setBusy(true);
    const task = live.kind === "oauth" ? revokeOAuthGrant(live.grant.id) : revokeProfileKey(profile, live.key.id);
    void task.then(onChanged).finally(() => setBusy(false));
  };

  return (
    <div className="waka-connect-connected">
      {metaParts.length ? (
        <p className="waka-settings-note" translate="no">
          {metaParts.join(" · ")}
        </p>
      ) : null}
      <span className="waka-connect-step-title">{say("connectWhatItRead")}</span>
      {reads.length ? (
        <ul className="waka-connect-reads">
          {reads.slice(0, 5).map((read) => (
            <li key={read.id}>
              <span>{readWords(locale, read)}</span>
              <span className="waka-connect-tool-status">{dateWords(Date.parse(read.readAt), now, locale)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="waka-settings-note">{say("connectNothingRead")}</p>
      )}

      {/* ONE QUESTION BEFORE CUTTING IT OFF, saying what stays. */}
      {asking ? (
        <>
          <p className="waka-settings-note" role="status">
            {formatMessage(locale, "connectDisconnectAsk", { name: displayName })}
          </p>
          {/* Cancel first, the act second, as every other confirm stands. */}
          <span className="waka-connect-pair">
            <button type="button" className="waka-over-clear waka-settings-cancel" onClick={() => setAsking(false)}>
              {say("worldCancel")}
            </button>
            <button type="button" className="waka-over-clear" disabled={busy} onClick={disconnect}>
              {say("connectDisconnect")}
            </button>
          </span>
        </>
      ) : (
        <span className="waka-connect-actions">
          <button type="button" className="waka-over-clear" onClick={() => setAsking(true)}>
            {say("connectDisconnect")}
          </button>
          {guided ? (
            <button type="button" className="waka-over-clear waka-settings-cancel" onClick={() => setShowSteps((was) => !was)}>
              {say(showSteps ? "connectHideSetupSteps" : "connectShowSetupSteps")}
            </button>
          ) : null}
        </span>
      )}

      {showSteps && guided ? (
        <div className="waka-connect-reopen">
          <GuidedSetup locale={locale} profile={profile} guided={guided} mcpUrl={mcpUrl} onChanged={onChanged} />
        </div>
      ) : null}
    </div>
  );
}

function readWords(locale: SupportedLocale, read: ApiMcpRead): string {
  const say = (key: MessageKey) => t(locale, key);
  switch (read.tool) {
    case "context":
      return read.detail ? formatMessage(locale, "mcpReadContextTopic", { words: read.detail }) : say("mcpReadContext");
    case "principles":
      return say("mcpReadPrinciples");
    case "recall":
      return read.detail ? formatMessage(locale, "mcpReadSearched", { words: read.detail }) : say("mcpReadSearchedPlain");
    case "inspirations":
      return say("mcpReadInspirations");
    case "inspiration":
      return say("mcpReadInspiration");
    case "signals":
      return say("mcpReadPatterns");
    case "top_of_mind":
      return say("mcpReadOnYourMind");
    case "profiles":
      return say("mcpReadProfile");
    case "other":
      return say("mcpReadOther");
  }
}
