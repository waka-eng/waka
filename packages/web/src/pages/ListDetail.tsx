/**
 * `/lists/:id` — One-by-one review page for a published broadcasted list
 * (goal `broadcast-lists`).
 *
 * Reached straight from Home's center character (wearing thinking glasses)
 * or by tapping a card in Inspirations (`Shared` / `Archived`). Always opens
 * straight in One-by-one mode, starting on `?item=<id>` when specified.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";

import { ListReader } from "../components/ListReader";
import { LoadingHome } from "../components/LoadingHome";
import { SurfaceHeader } from "../components/SurfaceHeader";
import { mayGoYet, useAgainByItself } from "../lib/again-by-itself";
import { fetchReadableList, markListOpened, type ApiReaderBroadcastListDetail } from "../lib/api/lists";
import { useAuth } from "../lib/auth-context";
import { readStoredLocale, t } from "../lib/i18n";
import { forgetTogetherLists } from "../lib/use-together-door";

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
          list={list}
          locale={locale}
          initialItemId={initialItemId}
          onDone={goBack}
        />
      </div>
    </main>
  );
}
