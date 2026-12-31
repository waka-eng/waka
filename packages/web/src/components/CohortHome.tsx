/**
 * `/together/c/:groupId` — One program, as a short calm list of doors.
 *
 * Answers one question: what is in my program?
 * Fixed order (empty sections are omitted):
 *   1. Live talk lit card (`• Now`, strict start/end times) -> opens talk with keyboard ready
 *   2. Which team, tour and bus: asked once, then one row (`GroupingAsk`; only when the program has any)
 *   3. `Your week` row (only when a tonight line, week reading, or enough saves exist; dot if unanswered)
 *   4. `Shared lists` (up to 3 + `See more`)
 *   5. `Talks` (schedule order)
 * Top right: quiet `People` link (with warm dot when someone is waiting to be met).
 * Bottom: `<` alone via `SurfaceHeader` (no capture bar clutter).
 */
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import {
  readMyMeetings,
  readTonightLine,
  readWeekOffer,
  readWeekReading,
  type ApiCohortMoment,
} from "../lib/api/cohorts";
import type { ApiReaderBroadcastListSummary } from "../lib/api/lists";
import { fetchStill } from "../lib/api/still";
import type { CohortSeat } from "../lib/cohort-membership";
import { holdTheKeyboard } from "../lib/desk-focus";
import { t, type SupportedLocale } from "../lib/i18n";
import type { ProfileStorageScope } from "../lib/profile-storage";
import { programPlaceHref, programPlaceState } from "../lib/program-days";
import { textLang } from "../lib/text-lang";
import { momentNow } from "../lib/week-moment";
import { dateWords, dayIn, timeIn } from "../lib/words";
import { GroupingCard } from "./GroupingAsk";
import { SurfaceHeader } from "./SurfaceHeader";

const LISTS_PREVIEW_LIMIT = 3;

function formatListDate(iso: string, locale: SupportedLocale): string {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? dateWords(ms, Date.now(), locale) : "";
}

export function CohortHome({
  scope,
  told,
  seat,
  lists,
  listsPhase,
  onRetryLists,
  backKind,
  onBack,
  locale,
}: {
  scope: ProfileStorageScope;
  /** they said their team, tour or bus: the schedule is read again */
  told: () => void;
  seat: CohortSeat;
  lists: ApiReaderBroadcastListSummary[];
  listsPhase: "loading" | "ready" | "unread";
  onRetryLists: () => void;
  backKind: "close" | "back";
  onBack: () => void;
  locale: SupportedLocale;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [showAllLists, setShowAllLists] = useState(false);
  const [showYourWeek, setShowYourWeek] = useState(false);
  const [yourWeekUnread, setYourWeekUnread] = useState(false);
  const [peopleUnread, setPeopleUnread] = useState(false);

  const basePath = `/together/c/${seat.id}`;
  const liveTalk = momentNow(seat.moments, Date.now());
  const scheduledTalks = seat.moments.filter((m) => m.id !== liveTalk?.id);
  const whenOf = (moment: ApiCohortMoment) =>
    `${dayIn(Date.parse(moment.startsAt), seat.timezone, locale)} ${timeIn(Date.parse(moment.startsAt), seat.timezone, locale)}`;

  useEffect(() => {
    const controller = new AbortController();
    setShowAllLists(false);
    setShowYourWeek(false);
    setYourWeekUnread(false);
    setPeopleUnread(false);

    void Promise.all([
      readTonightLine(seat.id, controller.signal).catch(() => null),
      readWeekReading(seat.id, controller.signal).catch(() => null),
      readWeekOffer(seat.id, controller.signal).catch(() => false),
      readMyMeetings(seat.id, controller.signal).catch(() => []),
      /* After danger was said nothing of WAKA's calls them to it: no light, and the row still opens. Not known, none either. */
      fetchStill(scope.profileId).catch(() => true as const),
    ]).then(([tonight, reading, offer, meetings, still]) => {
      if (controller.signal.aborted) return;
      setShowYourWeek(Boolean(tonight || reading || offer));
      setYourWeekUnread(still !== true && Boolean((tonight && !tonight.verdict) || (reading && !reading.verdict)));
      setPeopleUnread(meetings.some((m) => !m.both && m.mine === null));
    });

    return () => controller.abort();
  }, [seat.id, scope.profileId]);

  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if ((event.target as HTMLElement | null)?.closest?.("textarea, input, select")) return;
      onBack();
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [onBack]);

  const shownLists = showAllLists ? lists : lists.slice(0, LISTS_PREVIEW_LIMIT);
  const titleText = seat.name || say("togetherDoor");

  return (
    <main className="waka-cohort-week" lang={locale === "ko-KR" ? "ko" : "en"} data-cohort-home={seat.id} data-held-scroller>
      <div className="waka-week-column">
        <SurfaceHeader
          locale={locale}
          back={{ kind: backKind, onBack }}
          gesture={basePath}
          right={
            <Link to={`${basePath}/people`} className="waka-bl-copy" data-act="open-people">
              <span>{say("cohortPeople")}</span>
              {peopleUnread ? <span className="waka-door-dot" aria-hidden="true" /> : null}
            </Link>
          }
        />

        <h1 className="waka-together-title" lang={textLang(titleText)}>
          {titleText}
        </h1>

        {liveTalk ? (
          <Link
            to={`${basePath}/t/${liveTalk.id}`}
            state={{ focusNote: true }}
            onClick={() => holdTheKeyboard()}
            className="waka-together-now"
            data-now-talk={liveTalk.id}
          >
            <span className="waka-together-now-kicker">
              <span className="waka-door-dot" aria-hidden="true" />
              <span>{say("togetherNowLabel")}</span>
            </span>
            <span className="waka-together-now-title" lang={textLang(liveTalk.title)}>
              {liveTalk.title}
            </span>
            <span className="waka-cohort-when">{say("weekNoteLabel")}</span>
          </Link>
        ) : null}

        {seat.role === "owner" ? null : <GroupingCard key={seat.id} scope={scope} groupId={seat.id} moments={seat.moments} locale={locale} told={told} />}

        {showYourWeek ? (
          <div className="waka-week-list" data-your-week-door>
            <Link to={`${basePath}/week`} className="waka-cohort-moment waka-together-row">
              <span>{say("backWeekLabel")}</span>
              {yourWeekUnread ? <span className="waka-door-dot" aria-hidden="true" /> : null}
            </Link>
          </div>
        ) : null}

        {listsPhase === "unread" ? (
          <div className="waka-together-error">
            <p className="waka-together-empty" role="status">
              {say("notReached")}
            </p>
            <button type="button" className="waka-bl-pager-btn" data-act="retry" onClick={onRetryLists}>
              {say("worldRetry")}
            </button>
          </div>
        ) : shownLists.length > 0 ? (
          <section className="waka-week-part" data-shared-lists>
            <h2 className="waka-week-head">{say("togetherCohortListsHeading")}</h2>
            <div className="waka-together-feed">
              {shownLists.map((item) => {
                const dateLabel = formatListDate(item.publishedAt, locale);
                return (
                  <Link
                    key={item.id}
                    to={programPlaceHref(item.id)}
                    state={programPlaceState(scope, basePath)}
                    className="waka-together-card"
                    data-list-summary={item.id}
                    data-unread={item.isNew ? "" : undefined}
                  >
                    <div className="waka-together-card-head">
                      <span className="waka-together-card-title" lang={textLang(item.title)}>
                        {item.title}
                      </span>
                      {item.isNew ? (
                        <span className="waka-door-dot" role="img" aria-label={say("togetherNewListLabel")} />
                      ) : null}
                    </div>
                    <span className="waka-together-card-meta">
                      {item.momentTitle ? item.momentTitle : null}
                      {item.momentTitle && dateLabel ? " · " : null}
                      {dateLabel}
                    </span>
                  </Link>
                );
              })}
            </div>
            {lists.length > LISTS_PREVIEW_LIMIT && !showAllLists ? (
              <button
                type="button"
                className="waka-back-act"
                data-act="more-lists"
                onClick={() => setShowAllLists(true)}
              >
                {say("worldMoreInspirations")}
              </button>
            ) : null}
          </section>
        ) : null}

        {scheduledTalks.length > 0 ? (
          <section className="waka-week-part" data-talks>
            <h2 className="waka-week-head">{say("weekTalks")}</h2>
            <ul className="waka-week-list">
              {scheduledTalks.map((moment) => (
                <li key={moment.id} data-moment={moment.id}>
                  <Link to={`${basePath}/t/${moment.id}`} className="waka-cohort-moment">
                    <span lang={textLang(moment.title)}>{moment.title}</span>
                    <span className="waka-cohort-when">{whenOf(moment)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : !liveTalk && listsPhase === "ready" && lists.length === 0 ? (
          <p className="waka-week-none" data-no-talks>
            {say("weekNoTalks")}
          </p>
        ) : null}
      </div>
    </main>
  );
}
