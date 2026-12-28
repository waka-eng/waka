import { t, type SupportedLocale } from "../lib/locales";

// Explain the actions in the order a new user encounters them.
const STEPS = [
  { title: "worldHowSaveTitle", body: "worldHowSaveBody" },
  { title: "worldHowNoticeTitle", body: "worldHowNoticeBody" },
  { title: "worldHowRefineTitle", body: "worldHowRefineBody" },
  { title: "worldHowPrinciplesTitle", body: "worldHowPrinciplesBody" },
] as const;

/** The four steps, for Settings' own page: read as text, in the page's one
    card, never as rows. They wore the row a person presses (desktop audit,
    2026-12-27, SET-02), four of them with nothing behind any; the page's one
    row is its last, and it does the first step (founder, 2026-12-28: "Some of
    these are dead ends"). */
export function HowItWorksBody({ locale }: { locale: SupportedLocale }): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  return (
    /* STRIPPED: the lead line restating the title, and the "One companion,
       your memory" entry below. Founder, 2026-11-12: "strip all unnecessary
       descriptive text across the experience". */
    <ol className="waka-about-steps">
      {STEPS.map(step => <li key={step.title}>
        <h3>{say(step.title)}</h3>
        <p>{say(step.body)}</p>
      </li>)}
    </ol>
  );
}
