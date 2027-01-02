/**
 * `/lists/waiting` — One calm sitting across all unconfirmed broadcasted
 * inspirations waiting for this person across any number of broadcasts and
 * cohorts (goal `broadcast-lists`).
 *
 * Reached from Home's center character bubble (wearing thinking glasses) and
 * from unconfirmed cards in Inspirations → Shared. Own broadcasts and saves
 * waiting in `week-outbox` are excluded. Each broadcast is marked opened when
 * its first card is actually shown, and the sitting checks once more before
 * saying "All caught up." so a broadcast arriving mid-sitting is included.
 */
import { useCallback, useEffect, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";

import { ListReader, type BroadcastReviewCard } from "../components/ListReader";
import { LoadingHome } from "../components/LoadingHome";
import { SurfaceHeader } from "../components/SurfaceHeader";
import { mayGoYet, useAgainByItself } from "../lib/again-by-itself";
import { fetchBroadcastFeed, markListOpened, type ApiReaderBroadcastFeedItem } from "../lib/api/lists";
import { useAuth } from "../lib/auth-context";
import { readStoredLocale, t, type SupportedLocale } from "../lib/i18n";
import type { ProfileStorageScope } from "../lib/profile-storage";
import { forgetTogetherLists } from "../lib/use-together-door";
import { listItemsWaiting } from "../lib/week-outbox";

function feedToWaitingCards(
  shared: readonly ApiReaderBroadcastFeedItem[],
  scope: ProfileStorageScope,
): BroadcastReviewCard[] {
  const waiting = listItemsWaiting(scope);
  return shared
    .filter((item) => !item.own && !waiting.has(item.id))
    .map((item) => ({
      id: item.id,
      listId: item.listId,
      groupName: item.groupName,
      kind: item.kind,
      body: item.body,
      secondaryText: item.secondaryText,
      attribution: item.attribution,
      url: item.url,
      revision: item.revision,
      saveTimes: item.saveTimes,
      dismissedAt: item.dismissedAt,
    }));
}

export default function BroadcastSitting(): JSX.Element {
  const [searchParams] = useSearchParams();
  const initialItemId = searchParams.get("item");
  const { account, profile } = useAuth();
  const locale = profile?.preferredLocale ?? readStoredLocale();
  if (!account || !profile) return <LoadingHome />;
  const scope = { accountId: account.id, profileId: profile.id };
  return <BroadcastSittingBody key={JSON.stringify([scope.accountId, scope.profileId, initialItemId])} scope={scope} locale={locale} initialItemId={initialItemId} />;
}

function BroadcastSittingBody({ scope, locale, initialItemId }: { scope: ProfileStorageScope; locale: SupportedLocale; initialItemId: string | null }) {
  const navigate = useNavigate();
  const location = useLocation();
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);

  const fromState = (location.state as { from?: string } | null)?.from;
  const [cards, setCards] = useState<BroadcastReviewCard[] | null>(null);
  const [phase, setPhase] = useState<"loading" | "ready" | "unread">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setPhase("loading");
    void fetchBroadcastFeed(controller.signal)
      .then((feed) => {
        if (controller.signal.aborted) return;
        setCards(feedToWaitingCards(feed.shared, scope));
        setPhase("ready");
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setPhase(mayGoYet(error) ? "unread" : "ready");
        if (!mayGoYet(error)) setCards([]);
      });
    return () => controller.abort();
  }, [scope?.accountId, scope?.profileId, attempt]);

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

  const handleReach = useCallback(
    (listId: string) => {
      forgetTogetherLists(scope.profileId);
      void markListOpened(listId).catch(() => undefined);
    },
    [scope?.profileId],
  );

  const handleEmpty = useCallback(async (): Promise<BroadcastReviewCard[]> => {
    const feed = await fetchBroadcastFeed();
    return feedToWaitingCards(feed.shared, scope);
  }, [scope]);

  if (phase === "loading") return <LoadingHome />;

  if (phase === "unread") {
    return (
      <main className="waka-together-page" lang={locale === "ko-KR" ? "ko" : "en"} data-held-scroller>
        <div className="waka-together-column">
          <SurfaceHeader locale={locale} back={{ kind: "back", onBack: goBack }} gesture="/lists/waiting" />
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

  return (
    <main className="waka-together-page" lang={locale === "ko-KR" ? "ko" : "en"} data-broadcast-sitting data-held-scroller>
      <div className="waka-together-column">
        <SurfaceHeader locale={locale} back={{ kind: "back", onBack: goBack }} gesture="/lists/waiting" />
        <ListReader
          key={`waiting:${attempt}:${initialItemId ?? ""}`}
          scope={scope}
          cards={cards ?? []}
          locale={locale}
          initialItemId={initialItemId}
          endTitle={say("listOneEndTitle")}
          onReach={handleReach}
          onEmpty={cards && cards.length > 0 ? handleEmpty : undefined}
          onDone={goBack}
        />
      </div>
    </main>
  );
}
