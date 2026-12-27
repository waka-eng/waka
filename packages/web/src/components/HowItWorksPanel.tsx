import { t, type SupportedLocale } from "../lib/locales";

// Explain the actions in the order a new user encounters them.
const STEPS = [
  { title: "worldHowSaveTitle", body: "worldHowSaveBody" },
  { title: "worldHowNoticeTitle", body: "worldHowNoticeBody" },
  { title: "worldHowRefineTitle", body: "worldHowRefineBody" },
  { title: "worldHowPrinciplesTitle", body: "worldHowPrinciplesBody" },
] as const;

/** The steps alone: Settings shows them as its own sub-page, under its own
    header, so "<" goes back to Settings (founder, 2026-11-27: "there's no way
    to go back. We can only close it and then open it again").
    THEY ARE ROWS OF THE ONE LIST (desktop audit, 2026-12-27, SET-02): four
    bold headings over small lines were a fifth layout under one menu. Each
    step is a row now, its name over its line, as Account's row is a name
    over an address. The card that hung from home's corner (`HowItWorksPanel`)
    had no door left since 2026-11-26 and is gone. */
export function HowItWorksBody({ locale }: { locale: SupportedLocale }): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  return (
      <div className="waka-about-content waka-settings-section waka-settings-block">
      {/* STRIPPED: the lead line restating the title, and the "One
          companion, your memory" entry below. Founder, 2026-11-12:
          "strip all unnecessary descriptive text across the experience". */}
      <ol className="waka-about-steps waka-settings-list">
        {STEPS.map(step => <li key={step.title} className="waka-settings-row waka-settings-me">
          <span className="waka-settings-me-text">
            <h3>{say(step.title)}</h3>
            <span className="waka-settings-me-email">{say(step.body)}</span>
          </span>
        </li>)}
      </ol>
      </div>
  );
}
