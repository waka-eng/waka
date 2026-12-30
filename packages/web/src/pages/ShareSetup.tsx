/**
 * `/share-setup` — save from any app on an iPhone (goal `the-week-comes-home`,
 * plan G2). For everybody with an account, from Settings (2026-12-29).
 *
 * ONE PRESS: it makes the key, copies it and opens the Shortcut, which asks for
 * it. What is left is a paste and one Always Allow, and both are said here for
 * whoever comes back to the page.
 *
 * CONNECTED ONCE IT HAS BEEN USED. A key that was made and never reached the
 * Shortcut looked connected, and nothing on the page could finish it. A new press
 * ends the unused one first, so nobody runs out of keys by trying again.
 *
 * SIGNING OUT DOES NOT END IT (2026-12-30): the Shortcut holds the key, on whichever phone. So it is
 * said beside 연결 끊기, for somebody handing a phone on.
 *
 * The key can send one thing in and read nothing back (`routes/share-door.ts`).
 */
import { useCallback, useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";

import { Door } from "../components/Door";
import { LoadingHome } from "../components/LoadingHome";
import { McpCopyBlock } from "../components/McpCopyBlock";
import { ApiError } from "../lib/api";
import { createProfileKey, fetchProfileKeys, revokeProfileKey, type ApiProfileKey } from "../lib/api/profile-keys";
import { useAuth } from "../lib/auth-context";
import { copyWhenReady } from "../lib/copy-when-ready";
import { readStoredLocale, t, type MessageKey } from "../lib/locales";
import { onAnIphone } from "../lib/picture-ask";
import { SHARE_SHORTCUT_URL } from "../lib/share-shortcut";

export default function ShareSetup() {
  const { profile } = useAuth();
  const locale = profile?.preferredLocale ?? readStoredLocale();
  const say = (key: MessageKey) => t(locale, key);
  const [made, setMade] = useState<{ key: string; copied: boolean } | null>(null);
  const [live, setLive] = useState<ApiProfileKey[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<MessageKey | null>(null);
  const person = profile?.type === "human" ? profile.id : null;

  const load = useCallback(async () => {
    if (person) setLive((await fetchProfileKeys({ id: person, type: "human" })).filter((key) => key.access === "share"));
  }, [person]);
  useEffect(() => {
    if (!person || !SHARE_SHORTCUT_URL) return;
    let here = true;
    /* a list that will not come leaves the first step standing, not a blank */
    void load().catch(() => { if (here) setLive([]); });
    return () => { here = false; };
  }, [person, load]);

  if (!SHARE_SHORTCUT_URL || (profile && !person)) return <Navigate to="/" replace />;
  if (!person || live === null) return <LoadingHome />;

  const own = { id: person, type: "human" } as const;
  const connect = async () => {
    setBusy(true); setFailed(null);
    const making = (async () => {
      for (const key of live) if (!key.lastUsedAt) await revokeProfileKey(own, key.id);
      return (await createProfileKey(own, "iPhone", "share")).secret;
    })();
    /* INSIDE THE PRESS: later than this, an iPhone does not let a page copy. */
    const copying = copyWhenReady(making);
    try {
      const key = await making, copied = await copying;
      setMade({ key, copied });
      if (copied) window.location.assign(SHARE_SHORTCUT_URL);
    } catch (reason) {
      setFailed(reason instanceof ApiError && reason.status === 409 ? "shareSetupFull" : "shareSetupFailed");
    } finally { setBusy(false); }
  };
  const disconnect = async () => {
    setBusy(true); setFailed(null);
    try { for (const key of live) await revokeProfileKey(own, key.id); setMade(null); setLive([]); }
    catch { setFailed("shareSetupFailed"); await load().catch(() => undefined); }
    finally { setBusy(false); }
  };

  const home = <Link to="/" className="onb-quiet">{say("cohortJoinContinue")}</Link>;
  const off = <button type="button" className="onb-quiet" data-act="disconnect" disabled={busy} onClick={() => void disconnect()}>{say("shareSetupOff")}</button>;
  const lang = locale === "ko-KR" ? "ko" : "en";
  const above = failed ? <p className="form-error" role="alert">{say(failed)}</p> : null;
  if (made) return (
    <Door lang={lang} above={above}
      act={<a className="onb-peb onb-peb--lit" data-act="get-shortcut" href={SHARE_SHORTCUT_URL}>{say("shareSetupGet")}</a>}
      quiet={home}>
      <h1 id="share-title">{say("shareSetupTitle")}</h1>
      <ol className="onb-read-words onb-read-steps">
        <li><p>{say(made.copied ? "shareSetupCopied" : "shareSetupKey")}</p>
          <McpCopyBlock locale={locale} text={made.key} mode={made.copied ? "button" : "full"} copyLabel={say(made.copied ? "shareSetupCopyAgain" : "shareSetupCopy")} /></li>
        <li><p>{say("shareSetupUse")}</p></li>
        <li><p>{say("shareSetupOnly")}</p></li>
      </ol>
    </Door>
  );
  if (live.some((key) => key.lastUsedAt)) return (
    <Door lang={lang} say={{ key: "share-on", line: say("shareSetupOn"), note: `${say("shareSetupOnNote")} ${say("shareSetupStays")}`, titleId: "share-title" }} above={above}
      act={<Link to="/" className="onb-peb onb-peb--lit" data-act="continue">{say("cohortJoinContinue")}</Link>} quiet={off} />
  );
  /* A Shortcut is added on the phone it is for. */
  if (!onAnIphone()) return (
    <Door lang={lang} say={{ key: "share-elsewhere", line: say("shareSetupElsewhere"), note: live.length ? say("shareSetupStays") : undefined, titleId: "share-title" }} above={above}
      act={<Link to="/" className="onb-peb onb-peb--lit" data-act="continue">{say("cohortJoinContinue")}</Link>} quiet={live.length ? off : null} />
  );
  return (
    <Door lang={lang} say={{ key: "share-key", line: say("shareSetupTitle"), note: say("shareSetupWhat"), titleId: "share-title" }} above={above}
      act={<button type="button" className="onb-peb onb-peb--lit" data-act="connect" disabled={busy} onClick={() => void connect()}>{say("shareSetupGet")}</button>}
      quiet={home} />
  );
}
