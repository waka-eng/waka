/**
 * AN ADDRESS WITH NOTHING AT IT (audit ADDR-01, 2026-12-27).
 *
 * There was no such page. Signed in, any unknown address drew home and said
 * nothing; signed out, a one-word unknown address drew the first-run hello.
 * Either way a person who followed a broken link was shown a page they had
 * not asked for and no word that anything was wrong (Law 8: nothing fails in
 * silence). It is the one skeleton a closed cohort link stands on
 * (`components/Door.tsx`): the creature says the page is not here, in the
 * sentence the public page already uses for it (Law 3, one state has one
 * sentence), and the pebble is the way to WAKA.
 */
import { Link } from "react-router-dom";

import { Door } from "../components/Door";
import { useOptionalAuth } from "../lib/auth-context";
import { readStoredLocale, t } from "../lib/locales";

export default function NotHere(): JSX.Element {
  const auth = useOptionalAuth();
  const locale = auth?.profile?.preferredLocale ?? readStoredLocale();
  return (
    <Door lang={locale === "ko-KR" ? "ko" : "en"}
      say={{ key: "not-here", line: t(locale, "publicProfileMissingTitle"), titleId: "not-here-title" }}
      act={<Link to="/" replace className="onb-peb onb-peb--lit" data-act="go-home">{t(locale, "cohortJoinContinue")}</Link>} />
  );
}
