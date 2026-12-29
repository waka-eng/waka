/**
 * `/together` & `/together/c/:groupId` — Together / 함께 (Layout A, goal `broadcast-lists`, Phase 4).
 *
 * - Solo users (0 cohorts) see published global lists directly with zero group chrome.
 * - Cohort members (1+ cohorts) see space pills (`All`, each cohort's name, `From WAKA`).
 * - `/together` opens `All` by default (unified chronological stream of all published lists),
 *   with `From WAKA` filtering to global lists.
 * - `/together/c/:groupId` opens that cohort's full place (`CohortWeekView`) with that
 *   cohort's shared lists above talks, classmates' saves, Week Reading, meetings, and pods.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";

import { LoadingHome } from "../components/LoadingHome";
import { fetchReadableLists, type ApiReaderBroadcastListSummary } from "../lib/api/lists";
import { useAuth } from "../lib/auth-context";
import { rememberTogetherDoor } from "../lib/broadcast-lists";
import { readStoredLocale, t, type SupportedLocale } from "../lib/i18n";
import { textLang } from "../lib/text-lang";
import { useCohortSeat } from "../lib/use-cohort-seat";
import { forgetTogetherLists } from "../lib/use-together-door";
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
}: {
  item: ApiReaderBroadcastListSummary;
  locale: SupportedLocale;
  fromPath: string;
  showSpaceLabel: boolean;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const spaceLabel =
    item.audience === "cohort" ? item.groupName || say("weekPlaceCohort") : say("togetherFromWaka");
  const dateLabel = formatListDate(item.publishedAt, locale);

  return (
    <Link
      to={`/lists/${item.id}`}
      state={{ from: fromPath }}
      className="waka-together-card"
      data-list-summary={item.id}
      data-unread={item.isNew ? "" : undefined}
    >
      <div className="waka-together-card-head">
        <span className="waka-together-card-meta">
          {showSpaceLabel ? spaceLabel : null}
          {showSpaceLabel && item.momentTitle ? ` · ${item.momentTitle}` : item.momentTitle || null}
          {dateLabel ? `${showSpaceLabel || item.momentTitle ? " · " : ""}${dateLabel}` : null}
        </span>
        {item.isNew ? (
          <span className="waka-door-dot" role="img" aria-label={say("togetherNewListLabel")} />
        ) : null}
      </div>
      <h2 className="waka-together-card-title" lang={textLang(item.title)}>
        {item.title}
      </h2>
      {item.intro || item.preview ? (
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
  const [listsLoaded, setListsLoaded] = useState(false);
  const [filter, setFilter] = useState<"all" | "global">("all");

  useEffect(() => {
    if (!scope) return;
    const controller = new AbortController();
    void fetchReadableLists(controller.signal)
      .then((rows) => {
        if (controller.signal.aborted) return;
        setLists(rows);
        setListsLoaded(true);
      })
      .catch(() => {
        if (!controller.signal.aborted) setListsLoaded(true);
      });
    return () => controller.abort();
  }, [scope?.accountId, scope?.profileId]);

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

  const pillsNav =
    seats.length > 0 ? (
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
    ) : null;

  // Cohort full place under `/together/c/:groupId`
  if (groupId) {
    const activeSeat = seats.find((s) => s.id === groupId) ?? null;
    if (!activeSeat) {
      if (!cohort.asked) return <LoadingHome />;
      return <Navigate to="/together" replace />;
    }
    const cohortLists = lists.filter((row) => row.audience === "cohort" && row.groupId === activeSeat.id);
    const basePath = `/together/c/${activeSeat.id}`;
    const topContent = cohortLists.length > 0 ? (
      <section className="waka-together-cohort-lists" aria-label={say("togetherCohortListsHeading")}>
        <p className="waka-together-section-label">{say("togetherCohortListsHeading")}</p>
        <div className="waka-together-feed">
          {cohortLists.map((item) => (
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
        backTo="/together"
        header={pillsNav}
        topContent={topContent}
        onLeft={() => handleLeaveCohort(activeSeat.id)}
      />
    );
  }

  // `/together` unified stream (or clean global-only stream for solo users)
  if (!listsLoaded && !cohort.asked) return <LoadingHome />;

  const visibleLists = seats.length === 0 ? globalLists : filter === "global" ? globalLists : lists;

  return (
    <main className="waka-together-page" lang={locale === "ko-KR" ? "ko" : "en"} data-together>
      <div className="waka-together-column">
        <div className="waka-together-bar">
          <button
            type="button"
            className="waka-together-back"
            data-back="close"
            onClick={() => navigate("/")}
          >
            ← {say("togetherBackHome")}
          </button>
        </div>

        <h1 className="waka-together-title">{say("togetherDoor")}</h1>

        {pillsNav}

        {visibleLists.length === 0 ? (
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
