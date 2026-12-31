/**
 * THE WAY TO SOMEBODY WHO ANSWERS, ON A PAGE THAT IS NOT HOME (2026-12-31). The row home puts under
 * "Saved", in its words and its shape, where this page says that it is saved. It says no reason, nothing
 * is written down or sent, and it stands until they leave the page. The page it opens lies over this one,
 * so "<" is back to where they were, and it is loaded with it: there may be no network when it is pressed.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import type { Help } from '../lib/help-heard';
import { t, type SupportedLocale } from '../lib/locales';
import { overHere } from '../lib/over-here';
import { keyboardUp } from '../lib/use-page-follows-keyboard';
import { BubbleFoot } from './ReadingBubbleText';
import { SomebodyThere } from './SomebodyThere';
import { UnderWaka } from './UnderWaka';

const THERE = 'wakaThere', opened = () => Boolean((window.history.state as Record<string, unknown> | null)?.[THERE]);

/** The page of who answers, over the one they are on: what opens it, and the page while it is open. */
export function useHelpOver(locale: SupportedLocale): [open: (now: boolean) => void, page: JSX.Element | null] {
  const [there, setThere] = useState<{ now: boolean } | null>(null);
  /* A step of its own in the history, at the same address: the phone's own Back closes it and leaves nothing else.
     Home is told, for it puts an open inspiration down at any step back (`over-here`; seen at 390 and 1000). */
  useEffect(() => {
    if (!there) return undefined;
    const moved = () => { if (!opened()) setThere(null); };
    overHere.open = true;
    window.addEventListener('popstate', moved);
    return () => { overHere.open = false; window.removeEventListener('popstate', moved); };
  }, [there]);
  const thereNow = useRef(there); thereNow.current = there;
  useEffect(() => () => { if (thereNow.current && opened()) overHere.stays?.(thereNow.current.now); }, []);
  const back = () => { if (opened()) window.history.back(); else setThere(null); };
  return [now => { window.history.pushState({ ...window.history.state, [THERE]: true }, ''); setThere({ now }); },
    there ? createPortal(<SomebodyThere over now={there.now} locale={locale} onBack={back} />, document.body) as unknown as JSX.Element : null];
}

export function HelpHere({ help, locale, stood = false }: { help: Help; locale: SupportedLocale; /** Here as the page opened: nobody pressed, so the page is not moved to it. */ stood?: boolean }): JSX.Element {
  const row = useRef<HTMLDivElement>(null), [open, page] = useHelpOver(locale);
  /* ABOVE THE KEYBOARD, which on an iPhone lies over the page and does not make it shorter: while it is up the
     page ends at the keys (a clear border, so its words keep their place), and goes to the row, as the row comes. */
  useLayoutEffect(() => {
    const node = row.current, view = window.visualViewport, page = node?.closest<HTMLElement>('[data-held-scroller]') ?? null;
    if (!node) return undefined;
    let was = -1;
    const clear = () => {
      const covered = view && page && keyboardUp(view) ? Math.max(0, Math.round(page.getBoundingClientRect().bottom - view.offsetTop - view.height)) : 0;
      if (covered === was) return;
      const first = was < 0; was = covered;
      if (page) page.style.borderBottom = covered ? `${covered}px solid transparent` : '';
      if (covered) node.dataset.keyboard = '1'; else delete node.dataset.keyboard;
      if (first ? !stood : covered) node.scrollIntoView?.({ block: 'nearest' });
    };
    clear();
    view?.addEventListener('resize', clear); view?.addEventListener('scroll', clear);
    return () => { view?.removeEventListener('resize', clear); view?.removeEventListener('scroll', clear); if (page) page.style.borderBottom = ''; };
  }, []);
  return <div ref={row} className="waka-help-here" data-help-here>
    {/* Here, under what was saved, on a page whose bubble has its answers under WAKA too (a chat). */}
    <UnderWaka value={undefined}><BubbleFoot row={{ label: t(locale, 'thereRow'), run: () => open(help === 'now') }} /></UnderWaka>
    {page}
  </div>;
}
