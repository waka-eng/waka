/**
 * ═══ ONE WAKA IN A CHAT (founder, 2026-12-30) ═════════════════════════════
 *
 * It was two: one at the top of the thread, and one beside "WAKA가 답변을 적고 있어요". As the
 * answer came the second was gone and the first was there again, 620px away in one frame.
 *
 * It is one body now, drawn once for the whole thread. It stands by its own newest words: where
 * the answer will be while it is written, and at that same spot once it is there, so an answer
 * never moves it. Only a new message of theirs does, and then it is seen going.
 *
 * The thread keeps a place for it (`WakaPlace`) and this follows the last one: outside the
 * column where there is room beside it, over its words on a phone (`chat.css`).
 */
import { useEffect, useLayoutEffect, useRef } from 'react';

import { towards } from '../character/raster';
import { CREATURE_MARK } from '../character/sizes';
import { Companion } from './Companion';

/** Up and across to what they said; to its own words while it says them. */
const AT_THEIRS = towards(3, -2), AT_ITS_OWN = towards(3, 1);

export const WakaPlace = (): JSX.Element => <span className="chat-waka-place" data-waka-place="" aria-hidden="true" />;

export function ChatWaka({ does }: { does: 'listens' | 'says' | 'rests' }): JSX.Element {
  const body = useRef<HTMLSpanElement>(null), at = useRef<{ place: Element; x: number; y: number } | null>(null);
  const stand = useRef(() => {
    const node = body.current, thread = node?.parentElement; if (!node || !thread) return;
    const places = thread.querySelectorAll('[data-waka-place]'), place = places[places.length - 1];
    node.hidden = !place; if (!place) { at.current = null; return; }
    const home = thread.getBoundingClientRect(), here = place.getBoundingClientRect(), x = here.left - home.left, y = here.top - home.top, was = at.current;
    if (was && was.place === place && Math.abs(was.x - x) < 0.5 && Math.abs(was.y - y) < 0.5) return;
    /* it goes where it is needed next; anything else that shifts its place takes it along */
    if (was && was.place !== place && Math.hypot(was.x - x, was.y - y) > 2) node.dataset.goes = '1'; else if (!was || was.place === place) delete node.dataset.goes;
    at.current = { place, x, y };
    node.style.setProperty('--waka-x', `${x}px`); node.style.setProperty('--waka-y', `${y}px`);
  });
  useLayoutEffect(() => { stand.current(); });
  useEffect(() => {
    const thread = body.current?.parentElement; if (!thread || typeof ResizeObserver !== 'function') return undefined;
    const watch = new ResizeObserver(() => stand.current()); watch.observe(thread);
    return () => watch.disconnect();
  }, []);
  return <span ref={body} className="chat-waka" data-does={does} aria-hidden="true" hidden>
    <span className="chat-waka-leans"><Companion size={CREATURE_MARK} label="" pressable={false} look={does === 'listens' ? AT_THEIRS : does === 'says' ? AT_ITS_OWN : null} /></span>
  </span>;
}
