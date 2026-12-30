/** What happened, in five plain rows: one press is the answer. The same ones wherever somebody is reported. */
import type { ApiPeopleReason } from "../../lib/api/people";
import type { SupportedLocale } from "../../lib/locales";
import { peopleSay } from "../../lib/people-words";

const REASONS: readonly ApiPeopleReason[] = ["unkind", "pushing", "minor", "scam", "other"];

export function PeopleReasons({ locale, busy, onPick }: { locale: SupportedLocale; busy: boolean; onPick: (reason: ApiPeopleReason) => void }): JSX.Element {
  const say = peopleSay(locale);
  return <div className="waka-people-ways" role="group" aria-label={say("reportWhy")}>{REASONS.map((reason) => <button key={reason} type="button" className="waka-people-way" data-people-reason={reason} disabled={busy} onClick={() => onPick(reason)}>{say(reason)}</button>)}</div>;
}
