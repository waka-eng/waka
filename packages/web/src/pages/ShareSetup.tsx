/**
 * `/share-setup` — save from any app on an iPhone (goal `the-week-comes-home`,
 * plan G2). Three steps, once: make a key, add the Shortcut and paste the key
 * when it asks, then use the share button anywhere.
 *
 * The key can send one thing in and read nothing back (`routes/share-door.ts`),
 * and is shown once. Cohort members only, like the week it belongs to.
 */
import { useCallback, useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";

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
  const [live, setLive] = useState<ApiProfileKey[]>([]);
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
    void load().catch(() => undefined);
    return () => { here = false; };
  }, [person, load]);

  if (!SHARE_SHORTCUT_URL) return <Navigate to="/week" replace />;
  if (member === false || (profile && !person)) return <Navigate to="/" replace />;
  if (!person || member === null) return null;

  const act = async (work: () => Promise<void>) => {
    setBusy(true); setFailed(false);
    try { await work(); await load().catch(() => undefined); } catch { setFailed(true); } finally { setBusy(false); }
  };

  return (
    <main className="waka-legal-page" lang={locale === "ko-KR" ? "ko" : "en"}>
      <div className="waka-legal-column">
        <Link to="/week" className="waka-legal-home">WAKA</Link>
        <h1>{say("shareSetupTitle")}</h1>
        <p>{say("shareSetupWhat")}</p>
        <ol>
          <li>
            <p>{say("shareSetupKey")}</p>
            {made ? <McpCopyBlock locale={locale} text={made} copyLabel={say("shareSetupCopy")} /> : (
              <button type="button" className="btn-primary btn-doorway" data-act="make-key" disabled={busy}
                onClick={() => void act(async () => setMade((await createProfileKey({ id: person, type: "human" }, "iPhone", "share")).secret))}>{say("shareSetupMake")}</button>
            )}
          </li>
          <li>
            <p>{say("shareSetupAdd")}</p>
            <a className="btn-primary btn-doorway" data-act="get-shortcut" href={SHARE_SHORTCUT_URL}>{say("shareSetupGet")}</a>
          </li>
          <li><p>{say("shareSetupUse")}</p></li>
        </ol>
        {failed ? <p role="alert">{say("shareSetupFailed")}</p> : null}
        {live.length ? (
          <section aria-label={say("shareSetupOn")}>
            <p>{say("shareSetupOn")}</p>
            <button type="button" className="waka-phone-week-pick" data-act="disconnect" disabled={busy}
              onClick={() => void act(async () => { for (const key of live) await revokeProfileKey({ id: person, type: "human" }, key.id); setMade(null); setLive([]); })}>{say("shareSetupOff")}</button>
          </section>
        ) : null}
      </div>
    </main>
  );
}
