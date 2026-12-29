/**
 * `/lists/:id` — deep-linkable published shared list page
 * (goal `broadcast-lists`).
 *
 * - Uses `SurfaceHeader` (`<` alone) for consistent navigation across WAKA.
 * - Distinguishes 404 (not open) from network trouble (`notReached` +
 *   `useAgainByItself` auto-retry).
 * - Returns via browser history when navigated from inside the app so Back
 *   never loops, and restores reading mode/index/scroll after opening a save.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";

import { ListReader, listCopiedMessage } from "../components/ListReader";
import { LoadingHome } from "../components/LoadingHome";
import { SurfaceHeader } from "../components/SurfaceHeader";
import { mayGoYet, useAgainByItself } from "../lib/again-by-itself";
import { fetchReadableList, markListOpened, type ApiReaderBroadcastListDetail } from "../lib/api/lists";
import { useAuth } from "../lib/auth-context";
import { carryToSave } from "../lib/carry";
import { readStoredLocale, t } from "../lib/i18n";
import { forgetTogetherLists } from "../lib/use-together-door";
import { EMPTY_VIEW, viewHref } from "../lib/view-location";

const VIEW_MEM_PREFIX = "waka:list-view:";

interface RememberedView {
  mode: "list" | "one";
  index: number;
  scrollTop: number;
}

function readRememberedView(id: string): RememberedView | null {
  try {
    const raw = sessionStorage.getItem(`${VIEW_MEM_PREFIX}${id}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<RememberedView>;
    return {
      mode: parsed.mode === "one" ? "one" : "list",
      index: typeof parsed.index === "number" ? parsed.index : 0,
      scrollTop: typeof parsed.scrollTop === "number" ? parsed.scrollTop : 0,
    };
  } catch {
    return null;
  }
}

function writeRememberedView(id: string, view: RememberedView): void {
  try {
    sessionStorage.setItem(`${VIEW_MEM_PREFIX}${id}`, JSON.stringify(view));
  } catch {
    /* ignore */
  }
}

export default function ListDetail(): JSX.Element {
  const { id } = useParams<{ id: string }>();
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
  const [copiedNote, setCopiedNote] = useState<string>("");
  const scroller = useRef<HTMLElement>(null);
  const viewRef = useRef<{ mode: "list" | "one"; index: number }>({ mode: "list", index: 0 });
  const initialView = useMemo(() => (id ? readRememberedView(id) : null), [id]);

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

  // Restore scroll position after returning from an opened save.
  useEffect(() => {
    if (phase === "ready" && initialView?.scrollTop && scroller.current) {
      scroller.current.scrollTop = initialView.scrollTop;
    }
  }, [phase, initialView]);

  const goBack = useCallback(() => {
    if (fromState && window.history.length > 1) {
      navigate(-1);
      return;
    }
    navigate(fromState ?? "/together");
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

  const handleCopyLink = useCallback(async () => {
    if (!list) return;
    const shareUrl = `${window.location.origin}/lists/${list.id}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedNote(listCopiedMessage(list, locale));
      window.setTimeout(() => setCopiedNote(""), 3200);
    } catch {
      setCopiedNote("");
    }
  }, [list, locale]);

  const handleViewChange = useCallback(
    (view: { mode: "list" | "one"; index: number }) => {
      viewRef.current = view;
      if (id) {
        writeRememberedView(id, {
          ...view,
          scrollTop: scroller.current?.scrollTop ?? 0,
        });
      }
    },
    [id],
  );

  const openSave = useCallback(
    (inspirationId: string) => {
      if (!scope || !id) return;
      writeRememberedView(id, {
        ...viewRef.current,
        scrollTop: scroller.current?.scrollTop ?? 0,
      });
      const listPath = `/lists/${id}`;
      carryToSave(inspirationId, () => {
        navigate(viewHref({ ...EMPTY_VIEW, open: "saves", note: inspirationId }), {
          state: {
            wakaView: {
              scope: `${scope.accountId}:${scope.profileId}`,
              query: "",
              noteOver: listPath,
            },
          },
        });
      });
    },
    [navigate, scope, id],
  );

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
    <main ref={scroller} className="waka-together-page" lang={locale === "ko-KR" ? "ko" : "en"} data-list-page data-held-scroller>
      <div className="waka-together-column">
        <SurfaceHeader
          locale={locale}
          back={{ kind: "back", onBack: goBack }}
          gesture={id ? `/lists/${id}` : null}
          right={
            <button type="button" className="waka-bl-copy" data-act="copy-link" onClick={() => void handleCopyLink()}>
              {copiedNote ? say("listLinkCopied") : say("listCopyLink")}
            </button>
          }
        />
        {copiedNote ? (
          <p className="waka-bl-copied-note" role="status" data-copied-note>
            {copiedNote}
          </p>
        ) : null}
        <ListReader
          scope={scope}
          list={list}
          locale={locale}
          initialMode={initialView?.mode ?? "list"}
          initialIndex={initialView?.index ?? 0}
          onViewChange={handleViewChange}
          onOpenSave={openSave}
        />
      </div>
    </main>
  );
}
