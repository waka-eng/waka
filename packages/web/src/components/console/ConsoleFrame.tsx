/**
 * Shared scrolling frame for every `/cohort-console` screen.
 *
 * Carries `data-console data-held-scroller` so `useHeldGround` draws the bottom
 * gradient above `<` and nothing scrolls visibly underneath the way back.
 */
import type { ReactNode } from "react";

import type { SupportedLocale } from "../../lib/i18n";
import { SurfaceHeader, type SurfaceBack } from "../SurfaceHeader";

export function ConsoleFrame({
  locale,
  back,
  programName,
  gesture,
  children,
}: {
  locale: SupportedLocale;
  back: SurfaceBack;
  programName?: string;
  gesture: string;
  children: ReactNode;
}): JSX.Element {
  return (
    <main className="waka-page waka-console" lang={locale === "ko-KR" ? "ko" : "en"} data-console data-held-scroller>
      <SurfaceHeader locale={locale} back={back} title={programName} gesture={gesture} />
      {children}
    </main>
  );
}
