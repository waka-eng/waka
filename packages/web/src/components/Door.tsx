/**
 * THE DOOR, FOR A PAGE THAT IS NOT SIGN-IN (2026-12-25): the same ground,
 * light and creature a person meets when they sign in, for the pages that
 * stand on either side of it (a cohort's link, saving from the share
 * button). One material on every surface (Law 5): the link a student opens
 * and the sign-up it leads to are one place, not two products.
 */
import type { ReactNode } from "react";

import { Companion } from "./Companion";

export function Door({ lang, label, flareKey = 0, thinking = false, children }: { lang: string; /** the id of what names the page */ label?: string; flareKey?: number; thinking?: boolean; children?: ReactNode }) {
  return (
    <main className="login-shell waka-door waka-door--page" lang={lang}>
      <div className="waka-door-bloom" aria-hidden="true" />
      <section className="login-card" aria-labelledby={label}>
        <div className="waka-door-hero"><Companion size={104} flareKey={flareKey} thinking={thinking} /></div>
        {children}
      </section>
    </main>
  );
}
