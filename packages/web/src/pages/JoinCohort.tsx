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
 * with the notice's version. Joined, and only when the program has teams, tours
 * or buses, WAKA asks which is theirs (`GroupingAsk`), one press each.
 *
 * With `WAKA_COHORTS` unset the server answers "not available" and this page
 * says the link is not open, with the way home. Nothing else is reachable.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";

import { Door } from "../components/Door";
import { GroupingDoor } from "../components/GroupingAsk";
import { declineCohort, getCohortJoinPreview, joinCohort, joinedCohortId, seatBehindLink, type ApiCohortJoinPreview } from "../lib/api/cohorts";
import { mayGoYet, useAgainByItself } from "../lib/again-by-itself";
import { forgetCohortMembership } from "../lib/cohort-membership";
import { ApiError } from "../lib/api/http";
import { useAuth } from "../lib/auth-context";
import { insideAnApp, opensABrowser } from "../lib/in-app-browser";
import { OpenElsewhere } from "../components/OpenElsewhere";
import { invitationDrawn } from "../lib/front-door";
import { readStoredLocale, t } from "../lib/i18n";
import { textLang } from "../lib/text-lang";

type State =
  | { kind: "loading" }
  | { kind: "closed" }
  | { kind: "unread" }
  | { kind: "ready"; preview: ApiCohortJoinPreview }
  | { kind: "joining"; preview: ApiCohortJoinPreview }
  | { kind: "joined"; id: string; name: string; already?: boolean }
  | { kind: "failed"; preview: ApiCohortJoinPreview; reason: "notice" | "other" };

export default function JoinCohort() {
  const { code = "" } = useParams();
  const { isAuthenticated, account, profile } = useAuth();
  const accountId = account?.id, profileId = profile?.id;
  const scope = useMemo(() => (accountId && profileId ? { accountId, profileId } : null), [accountId, profileId]);
  const locale = profile?.preferredLocale ?? readStoredLocale();
  const [state, setState] = useState<State>({ kind: "loading" }), [attempt, setAttempt] = useState(0);
  /* A cohort names its people to each other, so a nameless profile gives
     the name classmates will see before joining (the door refuses without). */
  const nameless = isAuthenticated && !profile?.name?.trim();
  const [name, setName] = useState("");
  const joiningRef = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    getCohortJoinPreview(code, locale, controller.signal)
      .then(async (preview) => {
        /* THE LINK OPENED A SECOND TIME (rehearsal, 2026-12-28): it stays in the
           chat they got it in, and it read the notice to them again, with a
           "Later" that was counted as a no from someone who was in. */
        const existingId = isAuthenticated ? await joinedCohortId(code, controller.signal) : null;
        if (controller.signal.aborted) return;
        setState(existingId ? { kind: "joined", id: existingId, name: preview.name, already: true } : { kind: "ready", preview });
      })
      /* ONLY THE SERVER SAYS A LINK IS CLOSED (2026-12-29): one bad answer in a
         full hall told a student their invitation did not work, for good. */
      .catch(async (reason: unknown) => {
        if (controller.signal.aborted) return;
        if (mayGoYet(reason)) { setState({ kind: "unread" }); return; }
        /* AN ORGANIZER CLOSED IT (2026-12-30): it is closed to new people. Somebody
           already in, pressing the link in their chat, is still in. */
        const seat = isAuthenticated ? await seatBehindLink(code, locale, controller.signal) : null;
        if (controller.signal.aborted) return;
        setState(!seat ? { kind: "closed" } : seat.consented ? { kind: "joined", id: seat.id, name: seat.preview.name, already: true } : { kind: "ready", preview: seat.preview });
      })
      .catch((reason: unknown) => { if (!controller.signal.aborted) setState({ kind: mayGoYet(reason) ? "unread" : "closed" }); });
    return () => controller.abort();
  }, [code, locale, isAuthenticated, attempt]);
  const waiting = state.kind === "loading";
  useEffect(() => { if (!waiting) invitationDrawn(); }, [waiting]);
  const again = () => setAttempt((n) => n + 1);
  useAgainByItself(state.kind === "unread", again);

  const join = async (preview: ApiCohortJoinPreview) => {
    if (joiningRef.current) return;
    joiningRef.current = true;
    setState({ kind: "joining", preview });
    try {
      const joined = await joinCohort(code, preview.notice.version, preview.notice.locale, nameless ? name.trim() : undefined);
      forgetCohortMembership();
      setState({ kind: "joined", id: joined.cohort.id, name: joined.cohort.name });
    } catch (error) {
      setState({ kind: "failed", preview, reason: error instanceof ApiError && error.status === 409 ? "notice" : "other" });
    } finally {
      joiningRef.current = false;
    }
  };

  const back = `/join/${encodeURIComponent(code)}`;

  const lang = locale === "ko-KR" ? "ko" : "en";
  if (state.kind === "loading") return <Door lang={lang} above={<p className="sr-only" role="status">{t(locale, "cohortJoinLoading")}</p>} />;
  if (state.kind === "closed") return (
    <Door lang={lang} say={{ key: "closed", line: t(locale, "cohortJoinClosed") }}
      act={<Link to="/" className="onb-peb onb-peb--lit">{t(locale, "cohortJoinContinue")}</Link>} />
  );
  if (state.kind === "unread") return (
    <Door lang={lang} say={{ key: "unread", line: t(locale, "notReached"), note: t(locale, "joinNotReachedNote") }}
      act={<button type="button" className="onb-peb onb-peb--lit" data-act="again" onClick={again}>{t(locale, "worldRetry")}</button>} />
  );
  if (state.kind === "joined") return (
    <GroupingDoor scope={scope} groupId={state.id} locale={locale}
      goOn={(words) => <Link to="/" className="onb-peb onb-peb--lit" data-act="continue">{words}</Link>}
      before={(start) => (
        <Door lang={lang} say={{ key: "joined", line: state.name, lineLang: textLang(state.name), note: t(locale, state.already ? "cohortJoinAlready" : "cohortJoinJoined"), titleId: "join-title" }}
          act={start ? <button type="button" className="onb-peb onb-peb--lit" data-act="next" onClick={start}>{t(locale, "groupingNext")}</button>
            : <Link to="/" className="onb-peb onb-peb--lit" data-act="continue">{t(locale, "cohortJoinContinue")}</Link>} />
      )} />
  );
  const { preview } = state;
  /* ONE THING ON EACH SCREEN (founder, 2026-12-25: "too messy"). A stranger
     with the link meets the invitation. The notice is read on the screen that
     asks for the yes, whole and open, and nobody can say yes anywhere else.
     "With email" is said only inside another app, where Google refuses: in a real
     browser the next page leads with Google, and a password forgotten cannot be
     reset (rehearsal, 2026-12-28).
     IN KAKAOTALK THE BROWSER IS THE ACT (2026-12-30): an account made with email
     there stays in KakaoTalk's browser. This very address is what opens, so the
     invitation goes along; email is the one quiet way on, for both faces. */
  const byEmail = { from: back, emailChosen: true };
  if (!isAuthenticated && opensABrowser()) return (
    <Door lang={lang} say={{ key: "invited", line: preview.name, lineLang: textLang(preview.name), note: t(locale, "cohortJoinInvited"), titleId: "join-title" }}
      act={<OpenElsewhere locale={locale} main path={back} />}
      quiet={<Link to={`/login?signup=1&returnTo=${encodeURIComponent(back)}`} state={byEmail} className="onb-quiet" data-act="sign-up">{t(locale, "entryUseEmail")}</Link>} />
  );
  if (!isAuthenticated) return (
    <Door lang={lang} say={{ key: "invited", line: preview.name, lineLang: textLang(preview.name), note: t(locale, "cohortJoinInvited"), titleId: "join-title" }}
      above={<OpenElsewhere locale={locale} />}
      act={<Link to={`/login?signup=1&returnTo=${encodeURIComponent(back)}`} state={{ from: back }} className="onb-peb onb-peb--lit" data-act="sign-up">{t(locale, insideAnApp() ? "cohortJoinSignUp" : "loginCreateAccount")}</Link>}
      quiet={<Link to={`/login?returnTo=${encodeURIComponent(back)}`} state={{ from: back }} className="onb-quiet" data-act="sign-in">{t(locale, "cohortJoinSignIn")}</Link>} />
  );
  return (
    <Door lang={lang}
      above={<>
        {nameless ? (
          <label className="onb-well-label">
            <span className="sr-only">{t(locale, "cohortJoinNameLabel")}</span>
            <input className="onb-well" data-field="name" autoComplete="nickname" maxLength={120} placeholder={t(locale, "cohortJoinNameLabel")}
              value={name} onChange={(event) => setName(event.target.value)} />
          </label>
        ) : null}
      </>}
      act={<button type="button" className="onb-peb onb-peb--lit" data-act="join"
        aria-busy={state.kind === "joining" || undefined}
        disabled={state.kind === "joining" || (nameless && !name.trim())} onClick={() => void join(preview)}>
        {t(locale, "cohortJoinAgree")}
      </button>}
      /* a yes is only a yes beside a way not to give it */
      /* the cohort counts the press and nothing about who pressed; the way out never waits on it */
      quiet={<Link to="/" className="onb-quiet" data-act="not-now" onClick={() => { void declineCohort(code).catch(() => undefined); }}>{t(locale, "cohortJoinNotNow")}</Link>}>
      <h1 id="join-title" lang={textLang(preview.name)}>{preview.name}</h1>
      <article className="onb-read-words" lang={preview.notice.locale === "ko-KR" ? "ko" : "en"} aria-label={t(locale, "cohortJoinNoticeLabel")} tabIndex={0}>
        {preview.notice.paragraphs.map((paragraph, index) => <NoticeParagraph key={index} text={paragraph} />)}
      </article>
      {/* what went wrong, at the notice's left edge (audit JOIN-01, 2026-12-27):
          it was centred over the pebble, a third alignment on the page */}
      {state.kind === "failed" ? (
        <p className="onb-read-trouble" role="alert">{t(locale, state.reason === "notice" ? "cohortJoinNoticeChanged" : "cohortJoinFailed")}</p>
      ) : null}
    </Door>
  );
}

/** One paragraph of the notice, word for word. "What is kept: …" shows its
    first words as that part's name; the colon is still there to be heard. */
function NoticeParagraph({ text }: { text: string }) {
  const parts = /^([^:]{2,40})(: )(.+)$/su.exec(text);
  return parts ? <p><b>{parts[1]}<span className="sr-only">{parts[2]}</span></b>{parts[3]}</p> : <p>{text}</p>;
}
