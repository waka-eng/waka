import { useCallback, useEffect, useLayoutEffect, useState, type RefObject } from 'react';

/**
 * ═══ A LINE, PRESSED, OPENS WHAT IT STANDS ON (founder, 2026-12-27) ═══════
 *
 * At rest the creature's sentence stands alone. A press anywhere on its
 * bubble that is not a control opens the whole of it, in place; the same
 * press again, a press outside the bubble, or Escape puts it back. A right
 * click, or a long press where the browser makes one of it, opens the same
 * bubble and nothing else: no act is behind it alone (2026-12-28, "길게
 * 누르면 이게 보인다는건 전혀 유저가 모를 듯"). A new sentence starts shut:
 * nothing opens that the person did not open.
 */
export function useLineOpen(line: RefObject<HTMLElement | null>, text: string, opens: boolean) {
  const [opened, setOpened] = useState<string | null>(null);
  const open = opens && opened === text;
  const close = useCallback(() => setOpened(null), []);
  const toggle = useCallback(() => setOpened(was => was === text ? null : text), [text]);
  useEffect(() => {
    const inside = line.current?.closest<HTMLElement>('.jar-char-bubble-body');
    if (!opens || !inside) return;
    const press = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest('button, a, input, textarea')) return;
      /* Words being selected are not a press. */
      if (window.getSelection?.()?.toString()) return;
      toggle();
    };
    const reach = (event: MouseEvent) => { event.preventDefault(); setOpened(text); };
    inside.addEventListener('click', press);
    inside.addEventListener('contextmenu', reach);
    return () => { inside.removeEventListener('click', press); inside.removeEventListener('contextmenu', reach); };
  }, [opens, line, text, toggle]);
  /* Grown down over the creature, the bubble has no one left to point at: its tail goes (`data-over`). */
  useLayoutEffect(() => {
    const inside = line.current?.closest<HTMLElement>('.jar-char-bubble-body'), slot = inside?.closest('.jar-char-bubble');
    if (!open || !inside || !slot) return;
    const check = () => inside.toggleAttribute('data-over', inside.getBoundingClientRect().bottom > slot.getBoundingClientRect().bottom + 1);
    check();
    window.addEventListener('resize', check);
    return () => { window.removeEventListener('resize', check); inside.removeAttribute('data-over'); };
  }, [open, line]);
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
