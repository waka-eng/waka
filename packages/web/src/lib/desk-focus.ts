/**
 * WHERE THE KEYBOARD STANDS, AT A DESK (2026-12-29; docs/six-laws.md, Law 6).
 *
 * Every page that closed back to home left focus on the document: the page
 * remembers what opened it and gives focus back as it goes, but home is still
 * inert in that moment (or its bar is still fading in), and an inert element
 * takes no focus. The next Tab then began the whole screen again.
 */
import { useEffect, useRef } from 'react';
import { focusQuietly, pressedControl } from './press-origin';

/** A mouse or a trackpad: putting the caret in a field raises no keyboard over the page. */
export const atADesk = (): boolean =>
  typeof window.matchMedia === 'function' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

/** The caret goes to the first field asked for, only where no keyboard would rise. */
export function caretAtADesk(within: ParentNode | null | undefined, field = 'input:not([type="hidden"])'): void {
  if (atADesk()) within?.querySelector<HTMLElement>(field)?.focus({ preventScroll: true });
}

/**
 * AN IPHONE RAISES ITS KEYBOARD ONLY FOR A FIELD THAT TAKES THE CARET INSIDE
 * THE TAP, and keeps it up when the caret then moves to another field
 * (2026-12-29). So a press whose field is on a page still to come puts the
 * caret in a field nobody sees, until that one takes it. Gives back what was
 * typed meanwhile, and lets go soon after it was asked for. Only under a finger.
 */
export function holdTheKeyboard(): () => string {
  if (typeof window.matchMedia !== 'function' || !window.matchMedia('(pointer: coarse)').matches) return () => '';
  const field = document.createElement('input');
  field.type = 'text'; field.tabIndex = -1; field.setAttribute('aria-hidden', 'true'); field.autocomplete = 'off';
  /* 16px, or the page is zoomed to it */
  field.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;padding:0;border:0;opacity:0;font-size:16px;pointer-events:none';
  document.body.append(field);
  field.focus({ preventScroll: true });
  let late = 0;
  const gone = () => { window.clearTimeout(late); field.remove(); };
  const letGo = (ms: number) => { window.clearTimeout(late); late = window.setTimeout(gone, ms); };
  const typed = () => { letGo(1_500); return field.value; };
  letGo(15_000);
  field.addEventListener('blur', gone, { once: true });
  return typed;
}

const TRIES = 24, BETWEEN_MS = 60;
const nameOf = (node: HTMLElement) => node.getAttribute('aria-label') ?? node.textContent ?? '';

/**
 * Home remembers the last control of its own that held focus, and takes focus
 * back to it once a page over it has gone. A control drawn again meanwhile is
 * found by its class and its name, or, once it is clear that one is not coming
 * (home is on another line now), by its place alone. Anything that has taken focus by then
 * (a field, another page) keeps it.
 *
 * A PHONE TOO, UNSEEN (2026-12-29). It was left out because a phone has no Tab
 * and a ring round the door would be a change nobody asked for. But VoiceOver
 * stands where focus is, and every page that closed left it at the top of the
 * screen. An iPhone does not focus a button it taps, so the press is what is
 * remembered; the focus is never drawn (`focusQuietly`), and never a field.
 */
export function useFocusComesBack(away: boolean): void {
  const last = useRef<{ node: HTMLElement; className: string; name: string } | null>(null);
  const over = useRef(away);
  over.current = away;
  useEffect(() => {
    const note = (event: FocusEvent) => {
      const node = event.target;
      if (over.current || !(node instanceof HTMLElement) || node.closest('[data-jar-surface]')) return;
      last.current = { node, className: node.className, name: nameOf(node) };
    };
    document.addEventListener('focusin', note);
    return () => document.removeEventListener('focusin', note);
  }, []);
  const was = useRef(away);
  useEffect(() => {
    const returned = was.current && !away;
    const pressed = away && !was.current && !atADesk() ? pressedControl() : null;
    was.current = away;
    if (pressed && !pressed.closest('[data-jar-surface]')) last.current = { node: pressed, className: pressed.className, name: nameOf(pressed) };
    const from = last.current;
    const desk = atADesk();
    if (!returned || !from || (!desk && !from.node.matches("button, a[href], [role='button']"))) return;
    let left = TRIES, timer = 0;
    const back = () => {
      const now = document.activeElement;
      if (now && now !== document.body && !now.closest('[data-leaving]')) return;
      const alike = [...document.querySelectorAll<HTMLElement>(from.node.tagName)].filter(other => other.className === from.className && !other.closest('[inert]'));
      const node = from.node.isConnected ? from.node
        : alike.find(other => nameOf(other) === from.name) ?? (left < TRIES / 2 ? alike[0] : undefined);
      if (node) desk ? node.focus({ preventScroll: true }) : focusQuietly(node);
      if (document.activeElement !== node && --left > 0) timer = window.setTimeout(back, BETWEEN_MS);
    };
    back();
    return () => window.clearTimeout(timer);
  }, [away]);
}
