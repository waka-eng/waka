/**
 * ═══ THE COHORT'S PLACE (goal `the-week-comes-home`; parameterized for
 * multi-cohort in goal `broadcast-lists`, Phase 3) ════════════════════════
 *
 * `CohortWeekView` renders one cohort's full place (`CohortPlace`, `WeekSaid`,
 * `HomeBar`) at any `basePath` (`/week` or `/together/c/:groupId`), so back
 * navigation, opening a save from a reading line, and leaving one cohort never
 * hard-code `/week`.
 *
 * The default export `Week` keeps `/week` working seamlessly for single-cohort
 * links, tests, and existing bookmarks.
 */
import { carryToSave } from "../lib/carry";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Navigate, useLocation, useNavigate } from "react-router-dom";

import { CohortPlace } from "../components/CohortPlace";
import { HomeBar } from "../components/HomeBar";
import { WeekSaid } from "../components/WeekSaid";
import { useAuth } from "../lib/auth-context";
import { handToHome, type BarPress } from "../lib/bar-handoff";
import {
  cohortSeats,
  forgetCohortMembership,
  forgetCohortSeat,
  seatsSeen,
  type CohortSeat,
} from "../lib/cohort-membership";
import { forgetCohortPlacements } from "../lib/cohort-placement";
import { readStoredLocale, t, type SupportedLocale } from "../lib/i18n";
import type { ProfileStorageScope } from "../lib/profile-storage";
import { EMPTY_VIEW, viewHref } from "../lib/view-location";
import { supportedRecordingType } from "../lib/use-audio-recording";
import { dictationAvailable } from "../lib/use-dictation";

export function CohortWeekView({
  scope,
  seat,
  locale,
  basePath = "/week",
  backTo = "/",
  header,
  listsByMoment,
  generalLists,
  onLeft,
}: {
  scope: ProfileStorageScope;
  seat: CohortSeat;
  locale: SupportedLocale;
  /** Route path for this cohort view (e.g. `/week` or `/together/c/<id>`). */
  basePath?: string;
  /** Where the Back button and Escape lead. */
  backTo?: string;
  /** Optional space switcher header rendered above the cohort column. */
  header?: ReactNode;
  /** Talk-linked shared lists rendered inside each talk under its note. */
  listsByMoment?: Record<string, ReactNode>;
  /** General cohort shared lists rendered after the talks. */
  generalLists?: ReactNode;
  onLeft: () => void;
}): JSX.Element {
  const navigate = useNavigate();
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [saidKnown, setSaidKnown] = useState(false);

  const leaving = useRef(false);
  const goBack = useCallback((press?: BarPress) => {
    if (leaving.current) return;
    leaving.current = true;
    if (press) {
      handToHome(press);
      navigate("/");
      return;
    }
    navigate(backTo);
  }, [navigate, backTo]);

  const week = useLocation().state as { line?: string; from?: boolean } | null;
  const openSave = useCallback((note: string, line: string) => {
    carryToSave(note, () => {
      navigate(basePath, { replace: true, state: { line, from: true } });
      navigate(viewHref({ ...EMPTY_VIEW, open: "saves", note }), {
        state: { wakaView: { scope: `${scope.accountId}:${scope.profileId}`, query: "", noteOver: basePath } },
      });
    });
  }, [navigate, scope, basePath]);

  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if ((event.target as HTMLElement | null)?.closest?.("textarea, input, select")) return;
      goBack();
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [goBack]);

  return (
    <main className="waka-cohort-week" lang={locale === "ko-KR" ? "ko" : "en"} data-week>
      {header ? null : <h1 className="sr-only">{seat.name || say("weekPlaceCohort")}</h1>}
      <div className="waka-week-column">
        {header}
        <CohortPlace
          key={seat.id}
          scope={scope}
          cohortId={seat.id}
          cohortName={seat.name || undefined}
          moments={seat.moments}
          timezone={seat.timezone}
          locale={locale}
          saidKnown={saidKnown}
          listsByMoment={listsByMoment}
          generalLists={generalLists}
          said={
            <WeekSaid
              key={seat.id}
              cohortId={seat.id}
              profileId={scope.profileId}
              locale={locale}
              onOpenSave={openSave}
              onKnown={() => setSaidKnown(true)}
              first={week?.line}
              from={Boolean(week?.from)}
              onFrom={(line) => navigate(basePath, { state: { line, from: true } })}
              onBack={() => navigate(-1)}
            />
          }
          onLeft={() => {
            forgetCohortPlacements(scope, seat.id);
            forgetCohortMembership();
            forgetCohortSeat(scope, seat.id);
            onLeft();
          }}
        />
      </div>
      <HomeBar
        locale={locale}
        back={{ label: say("worldGoBack"), onBack: () => goBack() }}
        save={{
          onWrite: () => goBack({ kind: "write" }),
          onPhotos: (files) => goBack({ kind: "photos", files }),
          onSay: () => goBack({ kind: "say" }),
          canSay: dictationAvailable() || Boolean(supportedRecordingType()),
        }}
      />
    </main>
  );
}

type Seat = { kind: "asking" } | { kind: "away" } | ({ kind: "in" } & CohortSeat);

export default function Week() {
  const { account, profile } = useAuth();
  const locale = profile?.preferredLocale ?? readStoredLocale();
  const accountId = account?.id, profileId = profile?.id;
  const scope = useMemo(() => (accountId && profileId ? { accountId, profileId } : null), [accountId, profileId]);
  const [seat, setSeat] = useState<Seat>({ kind: "asking" });

  useEffect(() => {
    if (!scope) return;
    let live = true;
    const seen = seatsSeen(scope)[0] ?? null;
    if (seen) setSeat({ kind: "in", ...seen });
    void cohortSeats(scope).then((found) => {
      if (live) setSeat(found[0] ? { kind: "in", ...found[0] } : { kind: "away" });
    });
    return () => { live = false; };
  }, [scope]);

  if (!profile || !scope || seat.kind === "away") return seat.kind === "away" ? <Navigate to="/" replace /> : null;
  if (seat.kind === "asking") return null;

  return (
    <CohortWeekView
      scope={scope}
      seat={seat}
      locale={locale}
      basePath="/week"
      backTo="/"
      onLeft={() => setSeat({ kind: "away" })}
    />
  );
}
