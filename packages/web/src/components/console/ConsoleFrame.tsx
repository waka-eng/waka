/**
 * Shared frame for every page of a program.
 *
 * By itself (`/cohort-console*`) it carries `data-console data-held-scroller`
 * so `useHeldGround` draws the bottom gradient above `<` and nothing scrolls
 * visibly underneath the way back. Inside the admin menu (`/admin/c/:id/*`)
 * the menu stays where it is and the way back stands over the page's title.
 */
import { useContext, type ReactNode } from "react";
import { useLocation } from "react-router-dom";

import { t, type SupportedLocale } from "../../lib/i18n";
import { textLang } from "../../lib/text-lang";
import { AdminShell } from "../admin/AdminShell";
import { SurfaceHeader, useNativeBack, type SurfaceBack } from "../SurfaceHeader";
import { AdminRail } from "./console-base";

interface FrameProps {
  locale: SupportedLocale;
  back: SurfaceBack;
  programName?: string;
  gesture: string;
  children: ReactNode;
}

function InAdmin({ locale, back, programName, gesture, children }: FrameProps): JSX.Element {
  const { cohorts, cohortId } = useContext(AdminRail);
  useNativeBack(back.onBack, gesture);
  return (
    <AdminShell locale={locale} activeNav="programs" cohortsOn cohorts={cohorts} activeCohortId={cohortId} dataAttr={{ "data-console": true }}>
      <div className="waka-console waka-adm-console" lang={locale === "ko-KR" ? "ko" : "en"}>
        <div className="waka-adm-crumb">
          <button type="button" className="waka-adm-btn" data-act="console-back" onClick={() => void back.onBack()}>
            {t(locale, "worldBack")}
          </button>
          {programName ? <span lang={textLang(programName)}>{programName}</span> : null}
        </div>
        {children}
      </div>
    </AdminShell>
  );
}

export function ConsoleFrame(props: FrameProps): JSX.Element {
  const inAdmin = useLocation().pathname.startsWith("/admin/");
  if (inAdmin) return <InAdmin {...props} />;
  const { locale, back, programName, gesture, children } = props;
  return (
    <main className="waka-page waka-console" lang={locale === "ko-KR" ? "ko" : "en"} data-console data-held-scroller>
      <SurfaceHeader locale={locale} back={back} title={programName} gesture={gesture} />
      {children}
    </main>
  );
}
