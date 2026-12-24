import type { ApiWhoElsePerson } from '../lib/api/cohorts';
import { t, type SupportedLocale } from '../lib/locales';
import { textLang } from '../lib/text-lang';

/**
 * WHO ELSE KEPT THIS (goal `the-week-comes-home`, task D3). The classmates
 * who kept the same moment, the same link or something close in meaning,
 * each by name with their own light. Names, never a count: states render,
 * numerals never. Nothing at all when nobody: no "not yet".
 */
export function WhoElse({ people, locale }: { people: ApiWhoElsePerson[]; locale: SupportedLocale }) {
  if (!people.length) return null;
  return (
    <div className="waka-became-part" data-who-else>
      <span className="waka-became-what">{t(locale, 'whoElseKept')}</span>
      <ul className="waka-became-list waka-who-else">
        {people.map((person) => (
          <li key={person.profileId} className="waka-who-else-name" lang={textLang(person.name)}
            style={{ ['--who-hue' as string]: String(person.hue) }}>{person.name}</li>
        ))}
      </ul>
    </div>
  );
}
