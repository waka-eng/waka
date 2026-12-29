import { Fragment, useEffect, useRef, useState, type RefObject } from 'react';
import { pressedLately } from '../lib/press-origin';
import { textLang } from '../lib/text-lang';

/**
 * WHAT THE BUBBLE SAYS, SAID ALOUD (2026-12-29; docs/six-laws.md, Law 5).
 *
 * Every line home says is a bubble drawn new, and each was its own live region
 * born already holding its words. A region that arrives full never changed, so
 * to most screen readers "Saved", the thought that followed it and the line a
 * dot turned to were silence (`LiveWord` says the same of "Recording"). One
 * region stands here from the first frame, empty, and takes the sentence of
 * whichever bubble is up, once, when it is a different one.
 *
 * Read off the page and not passed in, because a dozen branches of home draw a
 * bubble and the next one must not have to remember this. It watches elements
 * and words only, never styles, so the canvas and the breath cost it nothing.
 */
const SENTENCES = '.jar-char-bubble-of, .waka-pair-own-words, .jar-char-bubble-reading, .jar-char-bubble-ask';
/** A sentence and what follows it arrive in the same breath, not in the same frame. */
const TOGETHER_MS = 350;
const SAID_MS = 8_000;

export function heardFrom(within: ParentNode): string {
  const bubble = [...within.querySelectorAll('.jar-char-bubble')].filter(one => !one.closest('[inert]')).at(-1);
  if (!bubble) return '';
  return [...bubble.querySelectorAll(SENTENCES)]
    .filter(one => !one.closest('[aria-hidden="true"], [role="alert"]') && !one.parentElement?.closest(SENTENCES))
    .map(one => (one.textContent ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}

export function BubbleHeard({ within, here }: { within: RefObject<HTMLElement>; /** The place the bubble is in is on screen. */ here: boolean }) {
  const [heard, setHeard] = useState('');
  const last = useRef(''), before = useRef(new Set<string>());
  const standing = useRef(''); standing.current = heard;
  useEffect(() => {
    const place = within.current;
    if (!here || !place || typeof MutationObserver === 'undefined') return;
    let timer = 0;
    const listen = () => { window.clearTimeout(timer); timer = window.setTimeout(() => {
      const now = heardFrom(place);
      if (!now || now === last.current) return;
      last.current = now;
      /* A line heard before that comes back by itself (after a notice has gone) is not news. */
      if (before.current.has(now) && !pressedLately(2_500)) return;
      before.current.add(now); setHeard(now);
    }, TOGETHER_MS); };
    const watch = new MutationObserver(() => {
      /* What was put away goes with its bubble, not eight seconds after it. */
      if (standing.current && heardFrom(place) !== standing.current) setHeard('');
      listen();
    });
    watch.observe(place, { childList: true, characterData: true, subtree: true });
    listen();
    return () => { window.clearTimeout(timer); watch.disconnect(); };
  }, [here, within]);
  /* Said, it goes: left there, it is a second copy of home's line for a finger to land on. */
  useEffect(() => {
    if (!heard) return;
    if (!here) { setHeard(''); return; }
    const timer = window.setTimeout(() => setHeard(''), SAID_MS);
    return () => window.clearTimeout(timer);
  }, [heard, here]);
  /* Line by line, because a save of one language is asked about in another. */
  return <p className="sr-only" role="status" aria-atomic="true" data-heard="">{heard ? heard.split('\n').map((line, at) => <Fragment key={at}>{at ? '\n' : null}<span lang={textLang(line)}>{line}</span></Fragment>) : null}</p>;
}
