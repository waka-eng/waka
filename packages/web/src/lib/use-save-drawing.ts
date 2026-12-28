import { useEffect, useRef, useState } from 'react';
import { fetchSaveDrawing, openSaveDrawing, type SaveDrawing } from './api/inspirations';

/** The pauses between looks while it is being drawn. After the last, the page
    settles without it, and it stands the next time this is opened. */
const DRAWING_LOOKS = [700, 700, 900, 1_100, 1_400, 1_600, 1_800] as const;

export interface DrawingRead { /** Something may still come: nothing is put under what they read until it has. */ coming: boolean; /** It was being drawn while they looked, said by the server; still so once it is `drawing` or `missed`. */ making?: boolean; /** It was said to be on its way, and did not come: there is none, or it is still being drawn. */ missed?: 'none' | 'later'; drawing: SaveDrawing | null }
/**
 * ═══ THE DRAWING ARRIVES WITHOUT MOVING THE PAGE (founder law: the world
 * never moves unless the person moved it) ═══
 *
 * The first opening is when it is made, and that takes a few seconds. Until
 * then WAKA's own thought stands where the drawing will, and what goes under
 * it waits, so the drawing takes the thought's place, top to top, and nothing
 * below it moves. But once the person has scrolled, pressed or typed they
 * have begun on what is there, and what is there stays: the drawing is kept
 * and stands the next time.
 *
 * Compared: swapping whenever it lands pushed the close inspirations down
 * under a finger; a space held open for it stood empty whenever there was no
 * drawing, which is often; waiting for the next opening every time kept it
 * from the one moment it is for.
 *
 * `free`: where nothing of WAKA's stood in its place, the page said it was
 * being drawn and it lands under everything else, so it moves nothing
 * whatever they have begun on (2026-12-28).
 */
export function useSaveDrawing(id: string, on: boolean, stands = true, free?: { readonly current: boolean }): DrawingRead {
  const [read, setRead] = useState<{ id: string } & DrawingRead>({ id, coming: on, drawing: null });
  const begun = useRef(false), page = useRef(stands); page.current = stands;
  useEffect(() => {
    if (!on) return;
    begun.current = false;
    let shown = false;
    const controller = new AbortController(), { signal } = controller, /* A touch while the page is still coming is on nothing yet. */ begin = () => { if (page.current) begun.current = true; };
    for (const kind of ['wheel', 'touchmove', 'pointerdown', 'keydown'] as const) window.addEventListener(kind, begin, { capture: true, passive: true, signal });
    void (async () => {
      let look = await openSaveDrawing(id, signal).catch(() => null);
      for (const wait of DRAWING_LOOKS) {
        if (signal.aborted || look?.phase !== 'drawing' || begun.current && !free?.current) break;
        if (!shown) { shown = true; setRead({ id, coming: true, making: true, drawing: null }); }
        await new Promise(resolve => window.setTimeout(resolve, wait));
        if (!signal.aborted) look = await fetchSaveDrawing(id, signal).catch(() => look);
      }
      if (signal.aborted) return;
      const drawing = look?.phase === 'ready' && !(shown && begun.current && !free?.current) ? look.drawing : null;
      setRead({ id, coming: false, ...(shown && !drawing ? { missed: look?.phase === 'drawing' ? 'later' as const : 'none' as const } : {}), ...(shown ? { making: true } : {}), drawing });
    })();
    return () => controller.abort();
  }, [id, on]);
  return !on ? { coming: false, drawing: null } : read.id === id ? read : { coming: true, drawing: null };
}
