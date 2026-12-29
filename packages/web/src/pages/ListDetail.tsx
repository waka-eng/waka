/**
 * `/lists/:id` — Scoped one-by-one review page for a single published
 * broadcasted list (direct link, Archived card, or author preview).
 *
 * Unlike `/lists/waiting` (which walks across all waiting broadcasts), this
 * route stays within the requested list and ends with "That's all of this one."
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";

import { ListReader, type BroadcastReviewCard } from "../components/ListReader";
import { LoadingHome } from "../components/LoadingHome";
import { SurfaceHeader } from "../components/SurfaceHeader";
import { mayGoYet, useAgainByItself } from "../lib/again-by-itself";
import { fetchReadableList, markListOpened, type ApiReaderBroadcastListDetail } from "../lib/api/lists";
import { useAuth } from "../lib/auth-context";
import { readStoredLocale, t } from "../lib/i18n";
import { forgetTogetherLists } from "../lib/use-together-door";
import { listItemsWaiting } from "../lib/week-outbox";

export default function ListDetail(): JSX.Element {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const initialItemId = searchParams.get("item");
  const { account, profile } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const locale = profile?.preferredLocale ?? readStoredLocale();
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);

  const scope = useMemo(
    () => (account && profile ? { accountId: account.id, profileId: profile.id } : null),
    [account?.id, profile?.id],
  );

  const fromState = (location.state as { from?: string } | null)?.from;
  const [list, setList] = useState<ApiReaderBroadcastListDetail | null>(null);
  const [phase, setPhase] = useState<"loading" | "ready" | "missing" | "unread">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!id || !scope) return;
    const controller = new AbortController();
    setPhase("loading");
    void fetchReadableList(id, controller.signal)
      .then((detail) => {
        if (controller.signal.aborted) return;
        setList(detail);
        setPhase("ready");
        forgetTogetherLists(scope.profileId);
        void markListOpened(detail.id).catch(() => undefined);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setPhase(mayGoYet(error) ? "unread" : "missing");
      });
    return () => controller.abort();
  }, [id, scope?.accountId, scope?.profileId, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  useAgainByItself(phase === "unread", retry);

  const goBack = useCallback(() => {
    if (fromState && window.history.length > 1) {
      navigate(-1);
      return;
    }
    if (fromState) {
      navigate(fromState);
      return;
    }
    navigate("/");
  }, [navigate, fromState]);

  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if ((event.target as HTMLElement | null)?.closest?.("textarea, input, select")) return;
      goBack();
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [goBack]);

  const viewingArchived = useMemo(() => {
    if (!list || !initialItemId) return false;
    const picked = list.items.find((item) => item.id === initialItemId);
    return Boolean(picked && !picked.saved && picked.dismissedAt);
  }, [list, initialItemId]);

  const cards = useMemo<BroadcastReviewCard[]>(() => {
    if (!list || !scope) return [];
    const waiting = listItemsWaiting(scope);
    return list.items
      .filter((item) => {
        if (item.saved || waiting.has(item.id)) return false;
        return viewingArchived ? Boolean(item.dismissedAt) : !item.dismissedAt;
      })
      .map((item) => ({
        id: item.id,
        listId: list.id,
        groupName: list.groupName || "",
        kind: item.kind,
        body: item.body,
        secondaryText: item.secondaryText,
        attribution: item.attribution,
        url: item.url,
        revision: item.revision,
        saveTimes: item.saveTimes,
        dismissedAt: item.dismissedAt,
      }));
  }, [list, scope, viewingArchived]);

  if (!scope || phase === "loading") return <LoadingHome />;

  if (phase === "unread") {
    return (
      <main className="waka-together-page" lang={locale === "ko-KR" ? "ko" : "en"} data-held-scroller>
        <div className="waka-together-column">
          <SurfaceHeader locale={locale} back={{ kind: "back", onBack: goBack }} gesture={id ? `/lists/${id}` : null} />
          <p className="waka-together-empty" role="status">
            {say("notReached")}
          </p>
          <p className="waka-together-note">{say("notReachedNote")}</p>
          <button type="button" className="waka-bl-pager-btn" data-act="retry" onClick={retry}>
            {say("worldRetry")}
          </button>
        </div>
      </main>
    );
  }

  if (phase === "missing" || !list) {
    return (
      <main className="waka-together-page" lang={locale === "ko-KR" ? "ko" : "en"} data-held-scroller>
        <div className="waka-together-column">
          <SurfaceHeader locale={locale} back={{ kind: "back", onBack: goBack }} gesture={id ? `/lists/${id}` : null} />
          <p className="waka-together-empty">{say("listUnavailable")}</p>
        </div>
      </main>
    );
  }

  return (
    <main className="waka-together-page" lang={locale === "ko-KR" ? "ko" : "en"} data-list-page data-held-scroller>
      <div className="waka-together-column">
        <SurfaceHeader locale={locale} back={{ kind: "back", onBack: goBack }} gesture={id ? `/lists/${id}` : null} />
        <ListReader
          key={`${list.id}:${initialItemId ?? ""}`}
          scope={scope}
          cards={cards}
          locale={locale}
          initialItemId={initialItemId}
          archivedOnly={viewingArchived}
          endTitle={say("listScopedEndTitle")}
          onDone={goBack}
        />
      </div>
    </main>
  );
}
