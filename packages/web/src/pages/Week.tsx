/**
 * ═══ THE COHORT'S WEEK (goal `the-week-comes-home`; rebuilt 2026-12-28) ═══
 *
 * A place reached from home by one word in home's corner, and left by the
 * "<" every page has. It was its own small app: three places as tabs across
 * the top, a composer of its own, the reading as two sentences at once, and
 * no way back, because a member's `/` came straight back here (audit COH-01,
 * COH-02; docs/six-laws.md, Laws 2 and 5, 2026-12-28).
 *
 * ONE PAGE, NO TABS. Its three places were Save, Back to you and the Cohort.
 *   · Save was a composer. Saving is home's bar and home's note screen, for
 *     everyone; "In the cohort" is chosen there, where the save is made. So
 *     this page wears home's bar (`HomeBar`), its pill on the same line, the
 *     left circle the way back, and has no composer.
 *   · Back to you was what the last save became, then two readings. What a
 *     save became is home's answer to every save, in the creature's bubble.
 *     The readings are what the creature says here, one at a time
 *     (`WeekSaid`).
 *   · The cohort is the page: the talks by day, what classmates put in, the
 *     people, the pod, and leaving (`CohortPlace`). A talk's note ("save this
 *     line") stands inside its talk.
 * So the page is the product's one skeleton: the creature and its bubble,
 * what it stands on under it, the bar at the foot.
 *
 * Only a cohort member reaches it. Anyone else, and everyone while
 * `WAKA_COHORTS` is off (the cohort door answers 404), is sent home. On
 * venue wifi it does not wait: a seat this phone has seen opens at once
 * (audit 2026-12-23 finding 14), and a dead network never sends anyone away.
 *
 * REPLACED (each with its date in docs/six-laws.md): "three places and
 * nothing else" and "one page, one composer" (2025-12-25); "open it during a
 * talk and be typing at once", the caret landing in the talk's note; the
 * talk changed with one tap (a save goes under the talk on the clock); the
 * composer's own camera door; and the week's own offline outbox for new
 * saves (`lib/week-outbox` is now the one line every save from home waits in).
 */
import { carryToSave } from "../lib/carry";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";

import { CohortPlace } from "../components/CohortPlace";
import { HomeBar } from "../components/HomeBar";
import { WeekSaid } from "../components/WeekSaid";
import { useAuth } from "../lib/auth-context";
import { handToHome, type BarPress } from "../lib/bar-handoff";
import { cohortSeat, forgetCohortMembership, forgetSeat, seatSeen, type CohortSeat } from "../lib/cohort-membership";
import { forgetCohortPlacements } from "../lib/cohort-placement";
import { readStoredLocale, t } from "../lib/i18n";
import { EMPTY_VIEW, viewHref } from "../lib/view-location";
import { readSeatAgain, sameSeat } from "../lib/seat-again";
import { supportedRecordingType } from "../lib/use-audio-recording";
import { dictationAvailable } from "../lib/use-dictation";

type Seat = { kind: "asking" } | { kind: "away" } | ({ kind: "in" } & CohortSeat);

const asSeat = ({ id, timezone, moments }: CohortSeat): CohortSeat => ({ id, timezone, moments });

export default function Week() {
  const { account, profile } = useAuth();
  const navigate = useNavigate();
  const locale = profile?.preferredLocale ?? readStoredLocale();
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const accountId = account?.id, profileId = profile?.id;
  const scope = useMemo(() => (accountId && profileId ? { accountId, profileId } : null), [accountId, profileId]);
  const [seat, setSeat] = useState<Seat>({ kind: "asking" });
  const [saidKnown, setSaidKnown] = useState(false);

  /* The seat is asked of the server; a dead hall answers nothing, so the
     last seat this phone saw is used until the network returns. Only a real
     answer (no cohort, or the flag off) sends the student away. A seat this
     phone has seen opens at once, and the answer follows. */
  useEffect(() => {
    if (!scope) return;
    let live = true;
    const seen = seatSeen(scope);
    if (seen) setSeat({ kind: "in", ...seen });
    void cohortSeat(scope).then((found) => { if (live) setSeat(found ? { kind: "in", ...found } : { kind: "away" }); });
    return () => { live = false; };
  }, [scope]);
  /* READ AGAIN, AND NOTHING MOVES UNDER A FINGER (2026-12-29). A schedule that
     changed is laid down as they come back to the page. If they are already
     touching it by the time the answer is here, it waits for the next time the
     page moves at their hand: coming back again, or opening a talk. */
  const held = useRef<CohortSeat | null>(null);
  const layDown = useCallback(() => {
    const seat = held.current; held.current = null;
    if (seat) setSeat((was) => (was.kind === "in" && !sameSeat(asSeat(was), seat) ? { kind: "in", ...seat } : was));
  }, []);
  useEffect(() => {
    if (!scope) return;
    let touched = true;
    const touch = () => { touched = true; };
    const back = () => { if (document.visibilityState !== "hidden") { touched = false; layDown(); } };
    for (const how of ["pointerdown", "keydown", "wheel"] as const) window.addEventListener(how, touch, { capture: true, passive: true });
    document.addEventListener("visibilitychange", back);
    const stop = readSeatAgain(scope, (seat) => {
      if (!seat) { setSeat((was) => (was.kind === "in" ? { kind: "away" } : was)); return; }
      held.current = seat;
      if (!touched) layDown();
    });
    return () => {
      stop(); held.current = null; document.removeEventListener("visibilitychange", back);
      for (const how of ["pointerdown", "keydown", "wheel"] as const) window.removeEventListener(how, touch, { capture: true });
    };
  }, [layDown, scope]);

  /* HOME'S BAR, AWAY FROM HOME: each door hands its press to home, which
     opens the one note screen (`lib/bar-handoff`). */
  const leaving = useRef(false);
  const toHome = useCallback((press?: BarPress) => {
    if (leaving.current) return;
    leaving.current = true;
    if (press) handToHome(press);
    navigate("/");
  }, [navigate]);
  /* A SAVE A LINE RESTS ON OPENS, AND ITS ONE WAY BACK IS THIS PAGE, on the
     line it was pressed on, its page still open (`noteOver`, `lib/use-view-navigation`). */
  const week = useLocation().state as { line?: string; from?: boolean } | null;
  const openSave = useCallback((note: string, line: string) => {
    if (!scope) return;
    carryToSave(note, () => {
      navigate("/week", { replace: true, state: { line, from: true } });
      navigate(viewHref({ ...EMPTY_VIEW, open: "saves", note }), { state: { wakaView: { scope: `${scope.accountId}:${scope.profileId}`, query: "", noteOver: "/week" } } });
    });
  }, [navigate, scope]);
  useEffect(() => {
    if (seat.kind !== "in") return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if ((event.target as HTMLElement | null)?.closest?.("textarea, input")) return;
      toHome();
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [seat.kind, toHome]);

  if (!profile || !scope || seat.kind === "away") return seat.kind === "away" ? <Navigate to="/" replace /> : null;
  if (seat.kind === "asking") return null;

  return (
    <main className="waka-cohort-week" lang={locale === "ko-KR" ? "ko" : "en"} data-week>
      <h1 className="sr-only">{say("weekPlaceCohort")}</h1>
      <div className="waka-week-column">
        <CohortPlace scope={scope} cohortId={seat.id} moments={seat.moments} timezone={seat.timezone} locale={locale} saidKnown={saidKnown} onTurn={layDown}
          said={<WeekSaid cohortId={seat.id} profileId={scope.profileId} locale={locale} onOpenSave={openSave} onKnown={() => setSaidKnown(true)}
            first={week?.line} from={Boolean(week?.from)} onFrom={(line) => navigate("/week", { state: { line, from: true } })} onBack={() => navigate(-1)} />}
          onLeft={() => { forgetCohortPlacements(scope, seat.id); forgetCohortMembership(); forgetSeat(scope); setSeat({ kind: "away" }); }} />
      </div>
      <HomeBar locale={locale}
        back={{ label: say("worldGoBack"), onBack: () => toHome() }}
        save={{
          onWrite: () => toHome({ kind: "write" }),
          onPhotos: (files) => toHome({ kind: "photos", files }),
          onSay: () => toHome({ kind: "say" }),
          canSay: dictationAvailable() || Boolean(supportedRecordingType()),
        }} />
    </main>
  );
}
