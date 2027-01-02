/**
 * `/connect/authorize?request=<uuid>` — everyday consent screen for OAuth 2.1
 * remote AI tool connections (Claude, ChatGPT, Claude Code, Cursor, Codex).
 *
 * Built on WAKA's native `<Door>` so approving a tool feels like the rest of
 * the app: one creature bubble naming the tool and its verified host, plain
 * words explaining what it can read, an opt-in checkbox (off by default —
 * `read_only` is always the safe default) to allow saving inspirations, and
 * one lit Allow pebble beside a quiet Not now line.
 */
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";

import { Door } from "../components/Door";
import { mayGoYet, useAgainByItself } from "../lib/again-by-itself";
import { ApiError } from "../lib/api/http";
import { decideOAuthRequest, fetchOAuthRequest, type ApiOAuthRequest } from "../lib/api/oauth";
import { useAuth } from "../lib/auth-context";
import { formatMessage, readStoredLocale, t } from "../lib/locales";
import { textLang } from "../lib/text-lang";
import "../styles/oauth-authorize.css";

/** Mirrors `SAFE_DESKTOP_SCHEMES` in `packages/api/src/lib/oauth.ts`. */
const ALLOWED_EDITOR_SCHEMES = new Set([
  "cursor:",
  "vscode:",
  "vscode-insiders:",
  "antigravity:",
]);

export function isSafeOAuthRedirect(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === "https:") return true;
    if (parsed.protocol === "http:") {
      return parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost" || parsed.hostname === "[::1]";
    }
    return ALLOWED_EDITOR_SCHEMES.has(parsed.protocol);
  } catch {
    return false;
  }
}

type State =
  | { kind: "loading" }
  | { kind: "expired" }
  | { kind: "unread" }
  | { kind: "ready"; request: ApiOAuthRequest; error?: "limit" | "failed" }
  | { kind: "submitting"; request: ApiOAuthRequest; action: "allow" | "deny" }
  | { kind: "returning"; request: ApiOAuthRequest; allowed: boolean };

export default function OAuthAuthorize({
  onRedirect = (url: string) => window.location.assign(url),
}: {
  /** Injectable for tests so jsdom does not attempt a real document navigation. */
  onRedirect?: (url: string) => void;
}): JSX.Element {
  const [params] = useSearchParams();
  const requestId = (params.get("request") ?? "").trim();
  const { profile } = useAuth();
  const locale = profile?.preferredLocale ?? readStoredLocale();
  const lang = locale === "ko-KR" ? "ko" : "en";

  const [state, setState] = useState<State>(() => (requestId ? { kind: "loading" } : { kind: "expired" }));
  const [allowSave, setAllowSave] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!requestId) {
      setState({ kind: "expired" });
      return;
    }
    const controller = new AbortController();
    setState({ kind: "loading" });
    fetchOAuthRequest(requestId, controller.signal)
      .then((request) => {
        if (controller.signal.aborted) return;
        // Safest default: Read only, unless the person explicitly checks the box.
        setAllowSave(false);
        setState({ kind: "ready", request });
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        if (reason instanceof ApiError && (reason.status === 400 || reason.status === 404)) {
          setState({ kind: "expired" });
          return;
        }
        setState({ kind: mayGoYet(reason) ? "unread" : "expired" });
      });
    return () => controller.abort();
  }, [requestId, attempt]);

  const retry = () => setAttempt((n) => n + 1);
  useAgainByItself(state.kind === "unread", retry);

  const decide = async (allow: boolean) => {
    if (state.kind !== "ready") return;
    const { request } = state;
    setState({ kind: "submitting", request, action: allow ? "allow" : "deny" });
    try {
      const { redirectTo } = await decideOAuthRequest({
        requestId: request.id,
        allow,
        ...(allow ? { access: allowSave ? "read_capture" : "read_only" } : {}),
      });
      if (!isSafeOAuthRedirect(redirectTo)) {
        setState({ kind: "ready", request, error: "failed" });
        return;
      }
      setState({ kind: "returning", request, allowed: allow });
      onRedirect(redirectTo);
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 404) {
        setState({ kind: "expired" });
        return;
      }
      if (error instanceof ApiError && error.status === 409) {
        setState({ kind: "ready", request, error: "limit" });
        return;
      }
      setState({ kind: "ready", request, error: "failed" });
    }
  };

  if (state.kind === "loading") {
    return <Door lang={lang} above={<p className="sr-only" role="status">{t(locale, "oauthLoading")}</p>} />;
  }

  if (state.kind === "expired") {
    return (
      <Door
        lang={lang}
        say={{ key: "expired", line: t(locale, "oauthExpiredTitle"), note: t(locale, "oauthExpiredNote") }}
        act={<Link to="/" className="onb-peb onb-peb--lit">{t(locale, "oauthGoHome")}</Link>}
      />
    );
  }

  if (state.kind === "unread") {
    return (
      <Door
        lang={lang}
        say={{ key: "unread", line: t(locale, "notReached"), note: t(locale, "oauthRetryNote") }}
        act={
          <button type="button" className="onb-peb onb-peb--lit" data-act="retry" onClick={retry}>
            {t(locale, "worldRetry")}
          </button>
        }
      />
    );
  }

  if (state.kind === "returning") {
    return (
      <Door
        lang={lang}
        say={{
          key: "returning",
          line: formatMessage(locale, state.allowed ? "oauthReturning" : "oauthDeclined", { name: state.request.clientName }),
          note: t(locale, "oauthCloseTabNote"),
        }}
        act={<Link to="/" className="onb-peb onb-peb--lit">{t(locale, "oauthGoHome")}</Link>}
      />
    );
  }

  const { request } = state;
  const submitting = state.kind === "submitting";
  const error = state.kind === "ready" ? state.error : undefined;
  const titleLine = formatMessage(locale, "oauthAskTitle", { name: request.clientName });

  return (
    <Door
      lang={lang}
      say={{
        key: request.id,
        line: titleLine,
        lineLang: textLang(titleLine),
        note: request.clientHost,
        titleId: "oauth-authorize-title",
      }}
      above={
        <div className="waka-oauth-scope">
          <p className="waka-oauth-summary">{t(locale, "oauthReadSummary")}</p>
          <label className="waka-oauth-allow">
            <input
              type="checkbox"
              checked={allowSave}
              disabled={submitting}
              onChange={(event) => setAllowSave(event.currentTarget.checked)}
            />
            <span>{t(locale, "connectAllowSave")}</span>
          </label>
          {error ? (
            <p className="waka-oauth-error" role="alert">
              {t(locale, error === "limit" ? "oauthLimitReached" : "oauthFailed")}
            </p>
          ) : null}
        </div>
      }
      act={
        <button
          type="button"
          className="onb-peb onb-peb--lit"
          data-act="allow"
          disabled={submitting}
          onClick={() => void decide(true)}
        >
          {t(locale, state.kind === "submitting" && state.action === "allow" ? "oauthAllowing" : "oauthAllow")}
        </button>
      }
      quiet={
        <button
          type="button"
          className="onb-quiet"
          data-act="deny"
          disabled={submitting}
          onClick={() => void decide(false)}
        >
          {t(locale, "oauthNotNow")}
        </button>
      }
    />
  );
}
