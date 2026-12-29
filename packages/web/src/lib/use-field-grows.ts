/**
 * A FIELD AS TALL AS ITS WORDS, WHERE THE BROWSER CANNOT DO IT ITSELF.
 *
 * `field-sizing: content` does it in the stylesheet, and an iPhone knows that
 * word only since iOS 26.2. Before it (found 2026-12-29 in a real WebKit with
 * the property taken away) the chat box stayed one line, so a longer message
 * was written blind, and an opened inspiration was cut at 40% of the window.
 * Where the property is known this does nothing, so one thing decides the
 * height; the stylesheet's own least and most hold either way.
 */
import { useLayoutEffect, type RefObject } from 'react';

const growsByItself = () => typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('field-sizing', 'content');

export function useFieldGrows(field: RefObject<HTMLTextAreaElement>, words: string, /** Changes when the field itself comes or goes. */ mounted: unknown = null): void {
  useLayoutEffect(() => {
    const node = field.current;
    if (!node || growsByItself()) return;
    const fit = () => {
      /* measured collapsed, which would let the page around it jump up */
      const held: [Element, number][] = [];
      for (let up = node.parentElement; up; up = up.parentElement) if (up.scrollTop) held.push([up, up.scrollTop]);
      node.style.height = 'auto';
      node.style.height = `${node.scrollHeight}px`;
      for (const [up, top] of held) up.scrollTop = top;
    };
    fit();
    /* another width is another number of lines */
    if (typeof ResizeObserver === 'undefined') return;
    let width = node.clientWidth;
    const watch = new ResizeObserver(() => { if (node.clientWidth !== width) { width = node.clientWidth; fit(); } });
    watch.observe(node);
    return () => watch.disconnect();
  }, [field, words, mounted]);
}
