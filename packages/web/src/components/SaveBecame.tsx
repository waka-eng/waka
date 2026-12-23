import { useEffect, useState } from 'react';
import { fetchInspiration, fetchSaveReaction, fetchSaveThemes, type SaveTheme } from '../lib/api';
import { getWhoElse, type ApiWhoElsePerson } from '../lib/api/cohorts';
import { inACohort } from '../lib/cohort-membership';
import { t, type SupportedLocale } from '../lib/locales';
import { textLang } from '../lib/text-lang';
import { WhoElse } from './WhoElse';

type Close = { id: string; words: string };
type Became = { line: string | null; close: Close[]; themes: SaveTheme[]; who: ApiWhoElsePerson[] };

/** First line of a save's words, or its first attachment's name. */
function leadOf(text: string, names: Array<string | null | undefined>): string {
  const words = text.trim();
  const breakAt = words.indexOf('\n');
  return (breakAt > 0 ? words.slice(0, breakAt) : words).trim() || names.find(Boolean) || '';
}

/**
 * ═══ WHAT A SAVE BECAME (journeys audit, item 7, 2026-12-06) ═══
 *
 * An opened save showed its words and nothing the product made of them, so
 * the line the creature said, the earlier saves it noticed and the readings
 * it now feeds were gone the moment the bubble faded. Under the words, in
 * the note's own column: the line as it was said, the saves it is close to
 * (each opens that save), and the readings it is part of, an active one lit
 * and an emerging one dim — light, never a word for the state.
 *
 * In a cohort, the classmates who kept the same thing (`WhoElse`, task D3);
 * outside one nothing is asked.
 *
 * Nothing at all when there is nothing: no heading over an empty space, no
 * "not yet". Every read is best effort; a failed one leaves its part out.
 * `onOpen` is absent while the open note has unsaved words, so a press can
 * never leave them behind; the close saves then read as words, not links.
 */
export function SaveBecame({ id, profileId, locale, onOpen }: { id: string; profileId: string | null; locale: SupportedLocale; onOpen?: (id: string) => void }) {
  const [became, setBecame] = useState<{ id: string; read: Became } | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const scope = profileId ? { profile: profileId } : {};
    void (async () => {
      const [reaction, themes, who] = await Promise.all([
        fetchSaveReaction(id, scope, controller.signal).catch(() => null),
        fetchSaveThemes(id, scope, controller.signal).catch(() => [] as SaveTheme[]),
        (profileId ? inACohort(profileId) : Promise.resolve(false))
          .then(member => (member ? getWhoElse(id, controller.signal) : []))
          .catch(() => [] as ApiWhoElsePerson[]),
      ]);
      const ready = reaction?.phase === 'ready' ? reaction : null;
      const close = (await Promise.all((ready?.connectsTo ?? []).slice(0, 3).map(other =>
        fetchInspiration(other, scope, controller.signal)
          .then(row => ({ id: row.id, words: leadOf(row.text, (row.attachments ?? []).map(item => item.name)) }))
          .catch(() => null)))).filter((row): row is Close => Boolean(row?.words));
      if (!controller.signal.aborted) setBecame({ id, read: { line: ready?.line ?? null, close, themes, who } });
    })();
    return () => controller.abort();
  }, [id, profileId]);
  const read = became?.id === id ? became.read : null;
  if (!read || (!read.line && !read.close.length && !read.themes.length && !read.who.length)) return null;
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  return (
    <section className="waka-became" aria-label={say('worldNoteBecame')}>
      {read.line ? <p className="waka-became-line" lang={textLang(read.line)}>{read.line}</p> : null}
      {read.close.length ? (
        <div className="waka-became-part">
          <span className="waka-became-what">{say('worldNoteBecameClose')}</span>
          <ul className="waka-became-list">
            {read.close.map(row => (
              <li key={row.id}>
                {onOpen
                  ? <button type="button" className="waka-became-save" lang={textLang(row.words)} onClick={() => onOpen(row.id)}>{row.words}</button>
                  : <span className="waka-became-save" lang={textLang(row.words)}>{row.words}</span>}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <WhoElse people={read.who} locale={locale} />
      {read.themes.length ? (
        <div className="waka-became-part">
          <span className="waka-became-what">{say('worldNoteBecameFeeds')}</span>
          <ul className="waka-became-list">
            {read.themes.map(theme => (
              <li key={theme.id} className={`waka-became-theme waka-became-theme--${theme.state}`} lang={textLang(theme.statement)}>{theme.statement}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
