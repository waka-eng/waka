/**
 * ═══ THE EARLIER SAVE ITSELF (founder, 2026-12-26) ═══
 *
 * "the experience project right after someone saves is just like not
 * providing immediate opportunities to follow up on that, find connections
 * with other things that they saved throughout the week or in the past".
 *
 * So the moment after a save shows one of the person's own earlier saves AS
 * THAT SAVE: the row the saves list draws (`waka-list-row`: its picture, its
 * own first words, its day), not a new card and not a label. A press opens
 * it on its own page (`?open=saves&note=`), the path every save opens by;
 * on the week page, where leaving would drop the talk they are in, the press
 * opens it where it stands (`whole`), as a close save always has there.
 * Nothing says "related": the person reads both and judges with their own
 * eyes, which is why this is the one thing shown.
 *
 * `kept` (the same day: "i dont want to kill those expectations and
 * anticipation with nothing found every time"): this earlier save was the
 * first of its kind, the one told "I'll keep it close", and a later save has
 * come back to it. The same row, lit: light is the only thing that differs.
 *
 * `LookingSaves` is the same rows while WAKA is still looking: the earlier
 * saves it is going through, dim, one at a time and once (no loop), so the three lights say
 * what they are doing without a sentence (founder, the same day: "the light
 * should make clear what its trying to do"). Motion explains: with reduced
 * motion there are the lights only. It ends in one of those saves, lit.
 */
import { useInRouterContext, useNavigate } from 'react-router-dom';

import type { CloseSave } from '../lib/api';
import { litParts } from '../lib/lit-words';
import { linkWords } from '../lib/link-words';
import { t, type SupportedLocale } from '../lib/locales';
import { textLang } from '../lib/text-lang';
import { EMPTY_VIEW, viewHref } from '../lib/view-location';
import { dateWords } from '../lib/words';
import { SavedPhoto } from './SavedPhoto';

/** The first line of a save; a pasted link is its site, a picture with nothing read off it is named as one. */
const saveLead = (save: CloseSave, locale: SupportedLocale) => {
  const first = save.words.split('\n')[0]!.trim();
  /* A pasted address is said by where it goes, never as the whole address. */
  if (/^https?:\/\/\S+$/i.test(first)) return linkWords({ original: first, fallback: first }).title;
  return first || t(locale, 'cohortPhoto');
};

function Row({ save, locale, whole }: { save: CloseSave; locale: SupportedLocale; whole?: boolean }) {
  const words = whole ? save.words.trim() || saveLead(save, locale) : saveLead(save, locale);
  return (
    <>
      {save.photoId ? <SavedPhoto id={save.photoId} className="waka-list-photo" /> : null}
      <span className="waka-list-words">
        {/* A picture with no words is its picture; it is named for a screen reader only, as in home's bubble. */}
        <span className={save.photoId && !save.words.trim() ? "sr-only" : "waka-list-lead"} lang={textLang(words)}>{litParts(words, save.lit).map((part, at) => part.lit ? <mark key={at} className="waka-lit">{part.text}</mark> : part.text)}</span>
        <span className="waka-list-meta">{dateWords(Date.parse(save.savedAt), Date.now(), locale)}</span>
      </span>
    </>
  );
}

type Card = {
  save: CloseSave; locale: SupportedLocale;
  /** How this surface opens a save; without it, the save's own page. */
  onOpen?: (id: string) => void;
  /** The press, for the count (`markLinkOpened`). */
  onOpened?: () => void;
  /** Shown, not pressable: while unsaved words could be left behind. */
  still?: boolean;
  /** Opened where it stands: all of its words. Given (true or false), the
      press is this surface's own and says which it is. */
  whole?: boolean;
  /** The promise kept: drawn lit. */
  kept?: boolean;
};

const rowClass = (kept?: boolean) => `waka-list-row waka-linked-save${kept ? ' waka-linked-save--lit' : ''}`;

function Pressed({ save, locale, onOpened, open, whole, kept }: Card & { open: (id: string) => void }): JSX.Element {
  return (
    <button type="button" className={rowClass(kept)} data-linked-save={save.id} aria-expanded={whole}
      onClick={() => { if (!whole) onOpened?.(); open(save.id); }}>
      <Row save={save} locale={locale} whole={whole} />
    </button>
  );
}

const page = (id: string) => viewHref({ ...EMPTY_VIEW, open: 'saves', note: id });

function Routed(props: Card): JSX.Element {
  const navigate = useNavigate();
  return <Pressed {...props} open={(id) => navigate(page(id))} />;
}

export function LinkedSave(props: Card): JSX.Element {
  const routed = useInRouterContext();
  if (props.still) return <span className={rowClass(props.kept)} data-linked-save={props.save.id}><Row save={props.save} locale={props.locale} /></span>;
  if (props.onOpen) return <Pressed {...props} open={props.onOpen} />;
  return routed ? <Routed {...props} /> : <Pressed {...props} open={(id) => window.location.assign(page(id))} />;
}

export function LookingSaves({ saves, locale }: { saves: readonly CloseSave[]; locale: SupportedLocale }): JSX.Element {
  /* Each passes once, the farthest first; the nearest comes last and stays. */
  const shown = Math.min(saves.length, 3);
  return (
    <span className="waka-looking-saves" aria-hidden="true">
      {saves.slice(0, shown).map((save, at) => (
        <span key={save.id} className="waka-list-row waka-linked-save waka-looking-save" style={{ animationDelay: `${(at ? shown - 1 - at : shown - 1) * 1.1}s` }}><Row save={save} locale={locale} /></span>
      ))}
    </span>
  );
}
