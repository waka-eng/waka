import { HomeActionIcon } from './HomeActionIcon';
import { t, type SupportedLocale } from '../lib/locales';
import { useDockMenu } from '../lib/use-dock-menu';

/** One thing the person can do with the line, as a row of its menu. */
export interface BubbleAct { icon: 'bubble' | 'edit' | 'share'; label: string; run: () => void }

/**
 * ═══ ONE ⋯ AT THE BUBBLE'S FOOT (founder, 2026-12-28, of the opened bubble,
 * twice: "so uglyyyy", "여전히 못생겼다고 생각합니다만") ═════════════════════
 *
 * The bubble says one line and offers one question. Everything else about the
 * line is behind the ⋯ every row in the product has: the same menu, the same
 * keys, the same sheet from the foot of a phone. Its first row shows what the
 * line came from; the rest answer it. With only one thing behind it the press
 * does that thing, since a menu of one is a press for nothing. While the
 * saves stand under the bubble it is the way to put them back.
 *
 * REPLACES the chevron under the words and the row of grey words it opened
 * (2026-12-28, earlier). A press on the bubble's own words still opens it.
 */
export function BubbleMore({ open, onToggle, locale, saves, acts = [] }: {
  open: boolean; onToggle: () => void; locale: SupportedLocale;
  /** What a press opens: their saves (true), only the rest of a cut line (false), or nothing (left out). */
  saves?: boolean; acts?: readonly BubbleAct[];
}) {
  const menu = useDockMenu();
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const showing = say(saves ? 'worldFromYourSaves' : 'worldLineWhole');
  const one = !acts.length;
  return <span ref={menu.wrap} className="jar-note-actions jar-char-bubble-acts-more">
    {open || one
      ? <button ref={menu.buttonProps.ref} type="button" className="jar-char-bubble-more" aria-expanded={open} aria-label={open ? say('worldClose') : showing} onClick={onToggle}>
        {open ? <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true" focusable="false"><path d="m7 7 10 10M17 7 7 17" /></svg>
          : <HomeActionIcon kind="more" />}
      </button>
      : <button {...menu.buttonProps} type="button" className="jar-char-bubble-more" aria-label={say('worldMoreActions')}><HomeActionIcon kind="more" /></button>}
    {menu.open && !open && !one ? <div {...menu.menuProps} className="waka-add-menu jar-draft-menu" aria-label={say('worldMoreActions')}>
      {saves !== undefined ? <button type="button" role="menuitem" className="waka-add-row" onClick={() => { menu.close(); onToggle(); }}>
        <HomeActionIcon kind={saves ? 'saves' : 'expand'} /><span>{showing}</span></button> : null}
      {acts.map(act => <button key={act.icon} type="button" role="menuitem" className="waka-add-row" onClick={() => { menu.close(); act.run(); }}>
        <HomeActionIcon kind={act.icon} /><span>{act.label}</span></button>)}
    </div> : null}
  </span>;
}
