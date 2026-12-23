/**
 * `/join/:code` — a student opens the cohort link (goal `the-week-comes-home`,
 * task C). Works signed out, and inside KakaoTalk's in-app browser, where the
 * link will arrive.
 *
 * What it shows is what the server's signed-out preview returns: the cohort's
 * name and the notice, in the reader's language. Nothing about any member.
 * Signed out, the way in is email sign-up first (Google is often refused
 * inside KakaoTalk); the door brings them straight back here. Signed in, one
 * press says yes to the notice it shows and joins, and that yes is stored
 * with the notice's version.
 *
 * With `WAKA_COHORTS` unset the server answers "not available" and this page
 * says the link is not open, with the way home. Nothing else is reachable.
 */
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { getCohortJoinPreview, joinCohort, type ApiCohortJoinPreview } from "../lib/api/cohorts";
import { forgetCohortMembership } from "../lib/cohort-membership";
import { ApiError } from "../lib/api/http";
import { useAuth } from "../lib/auth-context";
import { insideKakaoTalk } from "../lib/in-app-browser";
import { readStoredLocale, t } from "../lib/i18n";
import { textLang } from "../lib/text-lang";

type State =
  | { kind: "loading" }
  | { kind: "closed" }
  | { kind: "ready"; preview: ApiCohortJoinPreview }
  | { kind: "joining"; preview: ApiCohortJoinPreview }
  | { kind: "joined"; name: string }
  | { kind: "failed"; preview: ApiCohortJoinPreview; reason: "notice" | "other" };

export default function JoinCohort() {
  const { code = "" } = useParams();
  const { isAuthenticated, profile } = useAuth();
  const locale = profile?.preferredLocale ?? readStoredLocale();
  const [state, setState] = useState<State>({ kind: "loading" });
  /* A cohort names its people to each other, so a nameless profile gives
     the name classmates will see before joining (the door refuses without). */
  const nameless = isAuthenticated && !profile?.name?.trim();
  const [name, setName] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    getCohortJoinPreview(code, locale, controller.signal)
      .then((preview) => setState({ kind: "ready", preview }))
      .catch(() => { if (!controller.signal.aborted) setState({ kind: "closed" }); });
    return () => controller.abort();
  }, [code, locale]);

  const join = async (preview: ApiCohortJoinPreview) => {
    setState({ kind: "joining", preview });
    try {
      const joined = await joinCohort(code, preview.notice.version, preview.notice.locale, nameless ? name.trim() : undefined);
      forgetCohortMembership();
      setState({ kind: "joined", name: joined.cohort.name });
    } catch (error) {
      setState({ kind: "failed", preview, reason: error instanceof ApiError && error.status === 409 ? "notice" : "other" });
    }
  };

  const back = `/join/${encodeURIComponent(code)}`;
  const preview = state.kind === "ready" || state.kind === "joining" || state.kind === "failed" ? state.preview : null;

  return (
    <main className="waka-legal-page">
      <div className="waka-legal-column">
        <Link to="/" className="waka-legal-home">WAKA</Link>
        {state.kind === "loading" ? <p className="waka-legal-status" aria-busy="true">{t(locale, "cohortJoinLoading")}</p> : null}
        {state.kind === "closed" ? <p role="status">{t(locale, "cohortJoinClosed")}</p> : null}
        {state.kind === "joined" ? (
          <section aria-labelledby="join-title">
            <h1 id="join-title" lang={textLang(state.name)}>{state.name}</h1>
            <p>{t(locale, "cohortJoinJoined")}</p>
            <Link to="/week" className="btn-primary btn-doorway" data-act="continue">{t(locale, "cohortJoinContinue")}</Link>
          </section>
        ) : null}
        {preview ? (
          <section aria-labelledby="join-title">
            <p className="waka-legal-status">{t(locale, "cohortJoinInvited")}</p>
            <h1 id="join-title" lang={textLang(preview.name)}>{preview.name}</h1>
            <article lang={preview.notice.locale === "ko-KR" ? "ko" : "en"} aria-label={t(locale, "cohortJoinNoticeLabel")}>
              {preview.notice.paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
            </article>
            {state.kind === "failed" ? (
              <p className="form-error" role="alert">{t(locale, state.reason === "notice" ? "cohortJoinNoticeChanged" : "cohortJoinFailed")}</p>
            ) : null}
            {isAuthenticated ? (
              <>
                {nameless ? (
                  <label className="field">
                    <span className="field-label">{t(locale, "cohortJoinNameLabel")}</span>
                    <input className="field-input" data-field="name" autoComplete="nickname" maxLength={120}
                      value={name} onChange={(event) => setName(event.target.value)} />
                  </label>
                ) : null}
                <button type="button" className="btn-primary btn-doorway" data-act="join"
                  disabled={state.kind === "joining" || (nameless && !name.trim())} onClick={() => void join(preview)}>
                  {t(locale, "cohortJoinAgree")}
                </button>
              </>
            ) : (
              <>
                <Link to={`/login?signup=1&returnTo=${encodeURIComponent(back)}`} state={{ from: back }} className="btn-primary btn-doorway" data-act="sign-up">{t(locale, "cohortJoinSignUp")}</Link>
                <Link to={`/login?returnTo=${encodeURIComponent(back)}`} state={{ from: back }} className="waka-door-switch" data-act="sign-in">{t(locale, "cohortJoinSignIn")}</Link>
                {insideKakaoTalk() ? <p className="field-hint" data-kakao-hint>{t(locale, "loginKakaoOpenInBrowser")}</p> : null}
              </>
            )}
          </section>
        ) : null}
      </div>
    </main>
  );
}
