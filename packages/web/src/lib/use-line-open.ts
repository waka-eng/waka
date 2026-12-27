import { useCallback, useEffect, useState, type RefObject } from 'react';

/**
 * ═══ A LINE, PRESSED, OPENS WHAT IT STANDS ON (founder, 2026-12-27) ═══════
 *
 * At rest the creature's sentence stands alone. A press on it opens the
 * saves it stands on, in place; a press on it again, a press anywhere
 * outside its bubble, or Escape puts them away. A new sentence starts shut:
 * nothing opens that the person did not open.
 */
export function useLineOpen(line: RefObject<HTMLElement | null>, text: string) {
  const [opened, setOpened] = useState<string | null>(null);
  const open = opened === text;
  const close = useCallback(() => setOpened(null), []);
  const toggle = useCallback(() => setOpened(was => was === text ? null : text), [text]);
  useEffect(() => {
    if (!open) return;
    const bubble = () => line.current?.closest('.jar-char-bubble-body') ?? null;
    const away = (event: PointerEvent) => { const inside = bubble(); if (inside && event.target instanceof Node && !inside.contains(event.target)) close(); };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', key); };
  }, [open, close, line]);
  return { open, toggle, close };
}
