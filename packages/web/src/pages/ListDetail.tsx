/**
 * `/lists/:id` — deep-linkable published shared list page
 * (goal `broadcast-lists`, Phase 4).
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";

import { ListReader } from "../components/ListReader";
import { LoadingHome } from "../components/LoadingHome";
import { fetchReadableList, markListOpened, type ApiReaderBroadcastListDetail } from "../lib/api/lists";
import { useAuth } from "../lib/auth-context";
import { carryToSave } from "../lib/carry";
import { readStoredLocale, t } from "../lib/i18n";
import { forgetTogetherLists } from "../lib/use-together-door";
import { EMPTY_VIEW, viewHref } from "../lib/view-location";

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

  const backTo = (location.state as { from?: string } | null)?.from ?? "/together";
  const [list, setList] = useState<ApiReaderBroadcastListDetail | null>(null);
  const [phase, setPhase] = useState<"loading" | "ready" | "missing">("loading");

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
      .catch(() => {
        if (!controller.signal.aborted) setPhase("missing");
      });
    return () => controller.abort();
  }, [id, scope?.accountId, scope?.profileId]);

  const goBack = useCallback(() => {
    navigate(backTo);
  }, [navigate, backTo]);

  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if ((event.target as HTMLElement | null)?.closest?.("textarea, input, select")) return;
      goBack();
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [goBack]);

  const openSave = useCallback(
    (inspirationId: string) => {
      if (!scope || !id) return;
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

  if (phase === "missing" || !list) {
    return (
      <main className="waka-together-page" lang={locale === "ko-KR" ? "ko" : "en"}>
        <div className="waka-together-column">
          <div className="waka-together-bar">
            <button type="button" className="waka-together-back" data-back="close" onClick={goBack}>
              ← {say("togetherBack")}
            </button>
          </div>
          <p className="waka-together-empty">{say("listUnavailable")}</p>
        </div>
      </main>
    );
  }

  return (
    <main className="waka-together-page" lang={locale === "ko-KR" ? "ko" : "en"} data-list-page>
      <ListReader
        scope={scope}
        list={list}
        locale={locale}
        onOpenSave={openSave}
        onBack={goBack}
        backLabel={backTo === "/" ? say("togetherBackHome") : say("togetherBack")}
      />
    </main>
  );
}
