/**
 * How far WAKA is into what it may do this month: a step, never an amount, and
 * nothing at all before half. Both of a program's homes say it, under the
 * doors, so nothing above it moves when it arrives. The step is handed in: the
 * roster has it for one, the list of programs, which names nobody, for the other.
 */
import type { ApiProgramSpent } from "../../lib/api/lists";
import { t, type SupportedLocale } from "../../lib/i18n";

export function ProgramSpent({ spent, locale }: { spent?: ApiProgramSpent | null; locale: SupportedLocale }): JSX.Element | null {
  if (!spent) return null;
  return (
    <p className="waka-cohort-when" role="status" data-program-spent={spent}>
      {t(locale, spent === "all" ? "consoleSpentAll" : spent === "most" ? "consoleSpentMost" : "consoleSpentHalf")}
    </p>
  );
}
