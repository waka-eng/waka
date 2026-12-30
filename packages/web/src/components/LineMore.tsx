import { HomeActionIcon } from './HomeActionIcon';
import { t, type SupportedLocale } from '../lib/locales';
import { useDockMenu } from '../lib/use-dock-menu';

/** One thing the person can do with a line, as a row of its page's menu: its
    words and no mark (2026-12-29: a line's rows had marks and a principle's
    had none, for the same menu). `first`: it stands above Edit. */
export interface LineAct { first?: boolean; label: string; run: () => void; disabled?: boolean }

/** What answers a line, behind the ⋯ at the end of its page's foot
    (`LinePage`): the menu, keys and sheet every other ⋯ in the product has. */
export function LineMore({ locale, acts }: { locale: SupportedLocale; acts: readonly LineAct[] }) {
  const menu = useDockMenu(), name = t(locale, 'worldMoreActions');
  return <span ref={menu.wrap} className="jar-note-actions waka-line-more">
    <button {...menu.buttonProps} type="button" className="waka-home-bar-round waka-says-word"><HomeActionIcon kind="more" /><span>{name}</span></button>
    {menu.open ? <div {...menu.menuProps} className="waka-add-menu jar-draft-menu" aria-label={name}>
      {acts.map(act => <button key={act.label} type="button" role="menuitem" className="waka-add-row" disabled={act.disabled} onClick={() => { menu.close(); act.run(); }}><span>{act.label}</span></button>)}
    </div> : null}
  </span>;
}
