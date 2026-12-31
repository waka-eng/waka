/**
 * ═══ FROM THE SECOND LINE ON, THE WORDS HAVE THE BAR'S WHOLE WIDTH (2026-12-31) ═══
 * A long message on a phone was written in half of the bar, six short lines
 * between "<" and Send, and the oldest of them was cut through its middle. One
 * line stays where it was; a second gives the words the whole width, and what
 * is pressed stands in a row under them, each where it stood.
 *
 * `data-long` on the bar is whether the words need more than the one line's
 * place, always measured in that place and never in the wide one, so it cannot
 * go back and forth over the same words. `data-over` and `data-under` on the
 * field: there is more of it that way, and that edge fades.
 */
import { useLayoutEffect, type RefObject } from 'react';

/** The field's own space under its last line is not more words. */
const NEAR = 8;
export function useLongWords(field: RefObject<HTMLTextAreaElement>, words: string, /** Changes when the field itself comes or goes. */ mounted: unknown = null): void {
  useLayoutEffect(() => {
    const node = field.current, bar = node?.closest<HTMLElement>('[data-note-bar]');
    if (!node || !bar) return undefined;
    const edges = () => {
      node.toggleAttribute('data-over', node.scrollTop > 0);
      node.toggleAttribute('data-under', node.scrollHeight - node.clientHeight - node.scrollTop > NEAR);
    };
    const fit = () => {
      const top = node.scrollTop, height = node.style.height;
      bar.removeAttribute('data-long'); node.style.height = 'auto';
      const style = getComputedStyle(node), line = parseFloat(style.lineHeight) || 0;
      const long = words !== '' && line > 0 && node.scrollHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom) > line * 1.5;
      bar.toggleAttribute('data-long', long); node.style.height = height;
      /* Written at the end, the end is what is seen, and the lines over it are whole. */
      node.scrollTop = document.activeElement === node && node.selectionStart === node.value.length ? node.scrollHeight : top;
      edges();
    };
    fit();
    node.addEventListener('scroll', edges, { passive: true });
    let width = bar.clientWidth;
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => { if (bar.clientWidth !== width) { width = bar.clientWidth; fit(); } });
    watch?.observe(bar);
    return () => { watch?.disconnect(); node.removeEventListener('scroll', edges); };
  }, [field, words, mounted]);
}
