/**
 * `/together` & `/together/c/:groupId` — Together / 함께 (goal `broadcast-lists`).
 *
 * - Steady top frame across `All`, Cohort, and `WAKA`: `SurfaceHeader` (`<`
 *   going straight Home), `Together` title + 1-line explanation, and a single
 *   horizontally scrolling pill strip (hidden when only one space exists).
 * - When a cohort has a talk happening right now, `All` leads with a quiet
 *   "Now · <talk> ›" shortcut so joining a live lecture stays one tap away.
 * - Inside a cohort (`/together/c/:groupId`), talk-linked shared lists sit
 *   inside their talk below its note, and general lists sit below talks so the
 *   live talk is never shifted down.
 * - Never flashes "Nothing shared here yet" while loading or on network error;
 *   uses `notReached` + `useAgainByItself` auto-retry.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";

import { LoadingHome } from "../components/LoadingHome";
import { SurfaceHeader } from "../components/SurfaceHeader";
import { useAgainByItself } from "../lib/again-by-itself";
import { fetchReadableLists, type ApiReaderBroadcastListSummary } from "../lib/api/lists";
import { useAuth } from "../lib/auth-context";
import { rememberTogetherDoor } from "../lib/broadcast-lists";
import { readStoredLocale, t, type SupportedLocale } from "../lib/i18n";
import { textLang } from "../lib/text-lang";
import { useCohortSeat } from "../lib/use-cohort-seat";
import { forgetTogetherLists } from "../lib/use-together-door";
import { momentAt } from "../lib/week-moment";
import { dateWords } from "../lib/words";
import { CohortWeekView } from "./Week";

function formatListDate(iso: string, locale: SupportedLocale): string {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? dateWords(ms, Date.now(), locale) : "";
}

function ListSummaryCard({
  item,
  locale,
  fromPath,
  showSpaceLabel,
  compact = false,
}: {
  item: ApiReaderBroadcastListSummary;
  locale: SupportedLocale;
  fromPath: string;
  showSpaceLabel: boolean;
  compact?: boolean;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const spaceLabel =
    item.audience === "cohort" ? item.groupName || say("weekPlaceCohort") : say("togetherFromWaka");
  const dateLabel = formatListDate(item.publishedAt, locale);

  return (
    <Link
      to={`/lists/${item.id}`}
      state={{ from: fromPath }}
      className={`waka-together-card${compact ? " waka-together-card--compact" : ""}`}
      data-list-summary={item.id}
      data-unread={item.isNew ? "" : undefined}
    >
      <div className="waka-together-card-head">
        <h2 className="waka-together-card-title" lang={textLang(item.title)}>
          {item.title}
        </h2>
        {item.isNew ? (
          <span className="waka-door-dot" role="img" aria-label={say("togetherNewListLabel")} />
        ) : null}
      </div>
      <span className="waka-together-card-meta">
        {showSpaceLabel ? spaceLabel : null}
        {showSpaceLabel && item.momentTitle ? ` · ${item.momentTitle}` : !compact && item.momentTitle ? item.momentTitle : null}
        {dateLabel ? `${showSpaceLabel || (!compact && item.momentTitle) ? " · " : ""}${dateLabel}` : null}
      </span>
      {!compact && (item.intro || item.preview) ? (
        <p className="waka-together-card-preview" lang={textLang(item.intro || item.preview || "")}>
          {item.intro || item.preview}
        </p>
      ) : null}
    </Link>
  );
}

export default function Together(): JSX.Element {
  const { groupId } = useParams<{ groupId?: string }>();
  const { account, profile } = useAuth();
  const navigate = useNavigate();
  const locale = profile?.preferredLocale ?? readStoredLocale();
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);

  const scope = useMemo(
    () => (account && profile ? { accountId: account.id, profileId: profile.id } : null),
    [account?.id, profile?.id],
  );

  const cohort = useCohortSeat(scope);
  const [lists, setLists] = useState<ApiReaderBroadcastListSummary[]>([]);
  const [listsPhase, setListsPhase] = useState<"loading" | "ready" | "unread">("loading");
  const [attempt, setAttempt] = useState(0);
  const [filter, setFilter] = useState<"all" | "global">("all");

  useEffect(() => {
    if (!scope) return;
    const controller = new AbortController();
    setListsPhase("loading");
    void fetchReadableLists(controller.signal)
      .then((rows) => {
        if (controller.signal.aborted) return;
        setLists(rows);
        setListsPhase("ready");
      })
      .catch(() => {
        if (!controller.signal.aborted) setListsPhase("unread");
      });
    return () => controller.abort();
  }, [scope?.accountId, scope?.profileId, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  useAgainByItself(listsPhase === "unread", retry);

  // Escape on `/together` goes back to Home.
  useEffect(() => {
    if (groupId) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if ((event.target as HTMLElement | null)?.closest?.("textarea, input, select")) return;
      navigate("/");
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [groupId, navigate]);

  const seats = cohort.seats;
  const globalLists = useMemo(() => lists.filter((row) => row.audience === "everyone"), [lists]);
  const hasGlobalUnread = useMemo(() => globalLists.some((row) => row.isNew), [globalLists]);

  /* Active live talk across all joined cohorts so `All` can keep it one tap away. */
  const liveNow = useMemo(() => {
    const now = Date.now();
    for (const seat of seats) {
      const talk = momentAt(seat.moments, now);
      if (talk) return { seat, talk };
    }
    return null;
  }, [seats]);

  const handleLeaveCohort = useCallback(
    (leftGroupId: string) => {
      const remainingSeats = seats.filter((s) => s.id !== leftGroupId);
      cohort.forget(leftGroupId);
      if (scope) forgetTogetherLists(scope.profileId);
      const stillHasGlobal = globalLists.length > 0;
      if (scope && remainingSeats.length === 0 && !stillHasGlobal) {
        rememberTogetherDoor(scope, false);
        navigate("/", { replace: true });
        return;
      }
      navigate("/together", { replace: true });
    },
    [seats, cohort, scope, globalLists.length, navigate],
  );

  if (!scope) return <LoadingHome />;

  const showPills = seats.length > 0 && (seats.length > 1 || globalLists.length > 0 || Boolean(groupId));

  const topFrame = (
    <header className="waka-together-header">
      {!groupId ? (
        <SurfaceHeader locale={locale} back={{ kind: "close", onBack: () => navigate("/") }} gesture="/together" />
      ) : null}
      <h1 className="waka-together-title">{say("togetherDoor")}</h1>
      <p className="waka-together-subtitle">
        {seats.length > 0 ? say("togetherSubtitle") : say("togetherSubtitleSolo")}
      </p>
      {showPills ? (
        <nav className="waka-together-pills" aria-label={say("togetherDoor")}>
          <button
            type="button"
            className="waka-together-pill"
            data-active={!groupId && filter === "all" ? "1" : undefined}
            onClick={() => {
              setFilter("all");
              if (groupId) navigate("/together");
            }}
          >
            <span>{say("togetherAll")}</span>
          </button>
          {seats.map((seat) => {
            const unread = lists.some((row) => row.audience === "cohort" && row.groupId === seat.id && row.isNew);
            return (
              <button
                key={seat.id}
                type="button"
                className="waka-together-pill"
                data-cohort-pill={seat.id}
                data-active={groupId === seat.id ? "1" : undefined}
                onClick={() => navigate(`/together/c/${seat.id}`)}
              >
                <span>{seat.name || say("weekPlaceCohort")}</span>
                {unread ? (
                  <span className="waka-door-dot" role="img" aria-label={say("togetherNewListLabel")} />
                ) : null}
              </button>
            );
          })}
          {globalLists.length > 0 ? (
            <button
              type="button"
              className="waka-together-pill"
              data-active={!groupId && filter === "global" ? "1" : undefined}
              onClick={() => {
                setFilter("global");
                if (groupId) navigate("/together");
              }}
            >
              <span>{say("togetherFromWaka")}</span>
              {hasGlobalUnread ? (
                <span className="waka-door-dot" role="img" aria-label={say("togetherNewListLabel")} />
              ) : null}
            </button>
          ) : null}
        </nav>
      ) : null}
    </header>
  );

  // Cohort full place under `/together/c/:groupId`
  if (groupId) {
    const activeSeat = seats.find((s) => s.id === groupId) ?? null;
    if (!activeSeat) {
      if (!cohort.asked) return <LoadingHome />;
      return <Navigate to="/together" replace />;
    }
    const cohortLists = lists.filter((row) => row.audience === "cohort" && row.groupId === activeSeat.id);
    const basePath = `/together/c/${activeSeat.id}`;
    const byMoment: Record<string, ReactNode> = {};
    const general: ApiReaderBroadcastListSummary[] = [];
    const groupedByMoment = new Map<string, ApiReaderBroadcastListSummary[]>();
    for (const item of cohortLists) {
      if (item.groupMomentId) {
        const bucket = groupedByMoment.get(item.groupMomentId) ?? [];
        bucket.push(item);
        groupedByMoment.set(item.groupMomentId, bucket);
      } else {
        general.push(item);
      }
    }
    for (const [momentId, items] of groupedByMoment) {
      byMoment[momentId] = (
        <section className="waka-together-cohort-lists" aria-label={say("togetherCohortListsHeading")}>
          <p className="waka-together-section-label">{say("togetherCohortListsHeading")}</p>
          <div className="waka-together-feed">
            {items.map((item) => (
              <ListSummaryCard
                key={item.id}
                item={item}
                locale={locale}
                fromPath={basePath}
                showSpaceLabel={false}
                compact
              />
            ))}
          </div>
        </section>
      );
    }
    const generalLists = general.length > 0 ? (
      <section className="waka-together-cohort-lists" aria-label={say("togetherCohortListsHeading")}>
        <p className="waka-together-section-label">{say("togetherCohortListsHeading")}</p>
        <div className="waka-together-feed">
          {general.map((item) => (
            <ListSummaryCard key={item.id} item={item} locale={locale} fromPath={basePath} showSpaceLabel={false} />
          ))}
        </div>
      </section>
    ) : undefined;

    return (
      <CohortWeekView
        scope={scope}
        seat={activeSeat}
        locale={locale}
        basePath={basePath}
        backTo="/"
        header={topFrame}
        listsByMoment={byMoment}
        generalLists={generalLists}
        onLeft={() => handleLeaveCohort(activeSeat.id)}
      />
    );
  }

  // `/together` unified stream (or clean WAKA-only stream for solo users)
  if (listsPhase === "loading" && !cohort.asked) return <LoadingHome />;

  const visibleLists = seats.length === 0 ? globalLists : filter === "global" ? globalLists : lists;

  return (
    <main className="waka-together-page" lang={locale === "ko-KR" ? "ko" : "en"} data-together data-held-scroller>
      <div className="waka-together-column">
        {topFrame}

        {liveNow && filter === "all" ? (
          <Link
            to={`/together/c/${liveNow.seat.id}`}
            className="waka-together-now"
            data-now-talk={liveNow.talk.id}
          >
            <span className="waka-together-now-kicker">
              <span className="waka-door-dot" aria-hidden="true" />
              <span>{say("togetherNowLabel")}</span>
              {liveNow.seat.name ? <span> · {liveNow.seat.name}</span> : null}
            </span>
            <span className="waka-together-now-title" lang={textLang(liveNow.talk.title)}>
              {liveNow.talk.title} ›
            </span>
          </Link>
        ) : null}

        {listsPhase === "loading" ? (
          <p className="waka-together-empty" role="status">
            {say("loading")}
          </p>
        ) : listsPhase === "unread" ? (
          <div className="waka-together-error">
            <p className="waka-together-empty" role="status">
              {say("notReached")}
            </p>
            <p className="waka-together-note">{say("notReachedNote")}</p>
            <button type="button" className="waka-bl-pager-btn" data-act="retry" onClick={retry}>
              {say("worldRetry")}
            </button>
          </div>
        ) : visibleLists.length === 0 ? (
          <p className="waka-together-empty">{say("togetherEmpty")}</p>
        ) : (
          <div className="waka-together-feed">
            {visibleLists.map((item) => (
              <ListSummaryCard
                key={item.id}
                item={item}
                locale={locale}
                fromPath="/together"
                showSpaceLabel={seats.length > 0 && filter === "all"}
              />
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
