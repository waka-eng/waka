/**
 * `/together/c/:groupId/week` — What WAKA sees in your week, alone on its own page.
 *
 * Keeps WAKA's private reflection bubble quiet and separate from shared lists,
 * live talks, and people — just like Home.
 */
import { useCallback, useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { carryToSave } from "../lib/carry";
import { t, type SupportedLocale } from "../lib/i18n";
import type { ProfileStorageScope } from "../lib/profile-storage";
import { EMPTY_VIEW, viewHref } from "../lib/view-location";
import { SurfaceHeader } from "./SurfaceHeader";
import { WeekSaid } from "./WeekSaid";

export function CohortYourWeek({
  scope,
  cohortId,
  locale,
  onBack,
}: {
  scope: ProfileStorageScope;
  cohortId: string;
  locale: SupportedLocale;
  onBack: () => void;
}): JSX.Element {
  const navigate = useNavigate();
  const location = useLocation();
  const week = location.state as { line?: string; from?: boolean } | null;
  const basePath = `/together/c/${cohortId}/week`;

  const openSave = useCallback(
    (note: string, line: string) => {
      carryToSave(note, () => {
        navigate(basePath, { replace: true, state: { line, from: true } });
        navigate(viewHref({ ...EMPTY_VIEW, open: "saves", note }), {
          state: { wakaView: { scope: `${scope.accountId}:${scope.profileId}`, query: "", noteOver: basePath } },
        });
      });
    },
    [navigate, scope.accountId, scope.profileId, basePath],
  );

  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if ((event.target as HTMLElement | null)?.closest?.("textarea, input, select")) return;
      onBack();
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [onBack]);

  return (
    <main className="waka-cohort-week" lang={locale === "ko-KR" ? "ko" : "en"} data-cohort-week-page data-held-scroller>
      <div className="waka-week-column">
        <SurfaceHeader locale={locale} back={{ kind: "back", onBack }} srTitle={t(locale, "backWeekLabel")} gesture={basePath} />
        <WeekSaid
          key={cohortId}
          cohortId={cohortId}
          profileId={scope.profileId}
          locale={locale}
          onOpenSave={openSave}
          first={week?.line}
          from={Boolean(week?.from)}
          onFrom={(line) => navigate(basePath, { state: { line, from: true } })}
          onBack={() => navigate(-1)}
        />
      </div>
    </main>
  );
}
