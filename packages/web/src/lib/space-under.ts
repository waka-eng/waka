import { useEffect, useRef } from 'react';

/** Between what stands lowest under WAKA and the bar. */
const OVER_BAR = 8, REST_MS = 900;
const larger = () => (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) > 16.5;

/**
 * WAKA STEPS UP WHERE WHAT IS UNDER IT WOULD LIE ON THE BAR (founder, 2026-12-30, of faces with no words: "이뫁콘만 있으니깐
 * 뭐가 뭔지 모르렜음"). The words under the faces stand always, and on a short phone they and the way on under them need more
 * than there is. It goes up by what is missing, once: it stays there for every other thought, so a dot turns the
 * line and not the page. A window of another size starts again.
 * WITH LARGER TEXT IT DOES NOT: the bubble needs all there is over WAKA (at 320x568 it has two rows). There the way on
 * waits until a face is pressed, and has the place they had. `least`: what is needed anyway, in WAKA's heights.
 */
export function useSpaceUnder(acts: HTMLElement | null, least: number, step: (by: number | null) => void) {
  const missing = useRef(0), given = useRef(0), asked = useRef(least), now = useRef(step); now.current = step; asked.current = least;
  const fitNow = useRef<() => void>(() => undefined);
  useEffect(() => {
    const under = acts?.parentElement;
    if (!under || typeof MutationObserver === 'undefined') return undefined;
    let frame = 0, rest = 0;
    const size = () => parseFloat(getComputedStyle(under).getPropertyValue('--jar-char')) || 120;
    const give = () => {
      const by = Math.max(missing.current, asked.current * size());
      if (Math.abs(by - given.current) < 1) return;
      given.current = by; now.current(by ? by / size() : null);
    };
    const fit = () => {
      const bar = document.querySelector('.waka-home-bar-row')?.getBoundingClientRect();
      /* Where they are laid, and never where they are on their way to. */
      let end = 0;
      for (const one of under.querySelectorAll<HTMLElement>('.waka-feel:not([data-felt]) > .waka-feel-one, .waka-under-acts > .jar-char-bubble-acts, .waka-feel-says:has(> span)')) end = Math.max(end, one.offsetTop + one.offsetHeight);
      const mid = under.getBoundingClientRect().top + given.current;
      if (larger()) {
        if (bar?.height && under.querySelector('.waka-feel:not([data-felt])')) under.toggleAttribute('data-way-waits', mid - given.current + end > bar.top);
      } else if (bar?.height && end) missing.current = Math.max(missing.current, Math.ceil(mid + end + OVER_BAR - bar.top));
      give();
    };
    fitNow.current = give;
    /* And once more when WAKA has come to rest. */
    const soon = () => { cancelAnimationFrame(frame); window.clearTimeout(rest); frame = requestAnimationFrame(fit); rest = window.setTimeout(fit, REST_MS); };
    const again = () => { missing.current = 0; under.removeAttribute('data-way-waits'); soon(); };
    const drawn = new MutationObserver(soon); drawn.observe(under, { childList: true, subtree: true });
    window.addEventListener('resize', again); soon();
    return () => { cancelAnimationFrame(frame); window.clearTimeout(rest); drawn.disconnect(); window.removeEventListener('resize', again); };
  }, [acts]);
  useEffect(() => { fitNow.current(); }, [least]);
}
