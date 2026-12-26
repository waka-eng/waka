/**
 * `/share-setup` — save from any app on an iPhone (goal `the-week-comes-home`,
 * plan G2). Once: make a key, add the Shortcut and paste the key when it asks,
 * then use the share button anywhere. One step on the screen at a time.
 *
 * The key can send one thing in and read nothing back (`routes/share-door.ts`),
 * and is shown once. Cohort members only, like the week it belongs to.
 */
import { useCallback, useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";

import { Door } from "../components/Door";
import { McpCopyBlock } from "../components/McpCopyBlock";
import { createProfileKey, fetchProfileKeys, revokeProfileKey, type ApiProfileKey } from "../lib/api/profile-keys";
import { useAuth } from "../lib/auth-context";
import { inACohort } from "../lib/cohort-membership";
import { readStoredLocale, t } from "../lib/i18n";
import { SHARE_SHORTCUT_URL } from "../lib/share-shortcut";

export default function ShareSetup() {
  const { profile } = useAuth();
  const locale = profile?.preferredLocale ?? readStoredLocale();
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [member, setMember] = useState<boolean | null>(null);
  const [made, setMade] = useState<string | null>(null);
  const [live, setLive] = useState<ApiProfileKey[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const person = profile?.type === "human" ? profile.id : null;

  const load = useCallback(async () => {
    if (person) setLive((await fetchProfileKeys({ id: person, type: "human" })).filter((key) => key.access === "share"));
  }, [person]);
  useEffect(() => {
    if (!person || !SHARE_SHORTCUT_URL) return;
    let here = true;
    void inACohort(person).then((yes) => { if (here) setMember(yes); });
    /* a list that will not come leaves the first step standing, not a blank */
    void load().catch(() => { if (here) setLive([]); });
    return () => { here = false; };
  }, [person, load]);

  if (!SHARE_SHORTCUT_URL) return <Navigate to="/week" replace />;
  if (member === false || (profile && !person)) return <Navigate to="/" replace />;
  if (!person || member === null || live === null) return null;

  const act = async (work: () => Promise<void>) => {
    setBusy(true); setFailed(false);
    try { await work(); await load().catch(() => undefined); } catch { setFailed(true); } finally { setBusy(false); }
  };

  /* ONE STEP AT A TIME: the key; then, with it in hand, the Shortcut and how
     to use it; and once a key is live, that it is, and the way to end it. */
  const step = made ? "add" : live.length ? "on" : "key";
  const home = <Link to="/week" className="onb-quiet">{say("cohortJoinContinue")}</Link>;
  const lang = locale === "ko-KR" ? "ko" : "en";
  const above = failed ? <p className="form-error" role="alert">{say("shareSetupFailed")}</p> : null;
  if (step === "key") return (
    <Door lang={lang} say={{ key: "share-key", line: say("shareSetupTitle"), note: say("shareSetupWhat"), titleId: "share-title" }} above={above}
      act={<button type="button" className="onb-peb onb-peb--lit" data-act="make-key" disabled={busy}
        onClick={() => void act(async () => setMade((await createProfileKey({ id: person, type: "human" }, "iPhone", "share")).secret))}>{say("shareSetupMake")}</button>}
      quiet={home} />
  );
  if (step === "on") return (
    <Door lang={lang} say={{ key: "share-on", line: say("shareSetupOn"), titleId: "share-title" }} above={above}
      act={<Link to="/week" className="onb-peb onb-peb--lit" data-act="continue">{say("cohortJoinContinue")}</Link>}
      quiet={<button type="button" className="onb-quiet" data-act="disconnect" disabled={busy}
        onClick={() => void act(async () => { for (const key of live) await revokeProfileKey({ id: person, type: "human" }, key.id); setMade(null); setLive([]); })}>{say("shareSetupOff")}</button>} />
  );
  return (
    <Door lang={lang} above={above}
      act={<a className="onb-peb onb-peb--lit" data-act="get-shortcut" href={SHARE_SHORTCUT_URL}>{say("shareSetupGet")}</a>}
      quiet={home}>
      <h1 id="share-title">{say("shareSetupTitle")}</h1>
      <ol className="onb-read-words onb-read-steps">
        <li><p>{say("shareSetupKey")}</p><McpCopyBlock locale={locale} text={made ?? ""} copyLabel={say("shareSetupCopy")} /></li>
        <li><p>{say("shareSetupAdd")}</p></li>
        <li><p>{say("shareSetupUse")}</p></li>
      </ol>
    </Door>
  );
}
