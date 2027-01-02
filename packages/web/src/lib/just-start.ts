/**
 * A LETTER ON HOME BEGINS A NOTE (2026-12-30), at a desk.
 *
 * THE RISK IS THE FIRST LETTER. Korean is written through an input method, and
 * an input method only works into a field that ALREADY has the caret when the
 * key goes down. Opening the note on that key and moving the caret then is one
 * key too late: ㅎ lands alone and 하 comes out as ㅎㅏ. Moving the caret in the
 * middle of a syllable ends the syllable, with the same result.
 *
 * So a real field, unseen, has the caret while home is at rest, and the key goes
 * into it as into any field. Its words are shown on the note's page as they come,
 * and the caret goes over to that page only between syllables. Until then every
 * key still lands here, also while the page is being fetched.
 *
 * IT STANDS ASIDE for anything else that wants the keyboard: a field, a dialog,
 * a menu, a control reached with Tab, selected words (they may be about to be
 * copied). While it is empty, `isEditableTarget` does not count it as a field,
 * so "/", Escape, the arrows and a paste mean what they mean on home.
 */
import { useEffect, useRef } from 'react';
import { atADesk } from './desk-focus';

const WAITS = 'data-waits-for-words';
const HAS = 'has';
const TAKEN = '[aria-modal="true"], [role="menu"], [role="listbox"], .waka-home-bar-answer';
/** After this long without a key, no syllable is on its way from the input method. */
const QUIET_MS = 150, SOON_MS = 60, PATIENCE = 40;

/** The first words are still being written in the waiting field: nobody moves the caret. */
export const wordsAreComing = (): boolean => document.activeElement?.getAttribute(WAITS) === HAS;
/** The waiting field with nothing in it: to everybody else, home itself. */
export const onlyWaits = (node: Element): boolean => node.getAttribute(WAITS) === '';

export interface JustStart {
  /** Home is at rest and a note may be begun. */
  here: boolean;
  /** A save is on its way out of the notepad: the letters wait for it. */
  busy: boolean;
  /** Opens the note. Returns what is already written on it. */
  begin: () => string | null;
  onWords: (words: string) => void;
  onFind: () => void;
  label: string;
}

export function useJustStart(now: JustStart): void {
  const latest = useRef(now); latest.current = now;
  const changed = useRef(() => {});
  useEffect(() => {
    if (!atADesk()) return undefined;
    const field = document.createElement('textarea');
    field.setAttribute(WAITS, ''); field.tabIndex = -1; field.rows = 1; field.spellcheck = false; field.autocomplete = 'off';
    field.setAttribute('data-gramm', 'false'); field.setAttribute('data-1p-ignore', '');
    /* NAMED FROM THE START (2026-12-30). It had no name until a mouse was used, and
       it is the first thing in the page: to a screen reader, a field about nothing. */
    field.setAttribute('aria-label', latest.current.label);
    /* Where the note's first line will be, so a list of characters opens near it. */
    field.style.cssText = 'position:fixed;top:40%;left:50%;width:1px;height:1.4em;padding:0;border:0;opacity:0;font-size:16px;white-space:pre;overflow:hidden;resize:none;pointer-events:none';
    /* First in the page, so Tab from here goes to home's first control. */
    document.body.prepend(field);

    /* A MOUSE HAS BEEN USED, and Tab has not since. Somebody who moves by
       keyboard or by ear keeps their place, and their own keys. */
    let mouse = false, down = false, composing = false, begun = false, before = '', soon = 0, over = 0, tries = 0;

    const free = () => {
      const at = document.activeElement;
      if (!at || at === document.body) return true;
      return at.matches('button, a[href], [role="button"]') && !at.matches(':focus-visible') && !at.closest('[data-jar-surface]');
    };
    const take = () => {
      const selected = document.getSelection();
      if (!latest.current.here || !mouse || down || !free() || (selected && !selected.isCollapsed) || document.querySelector(TAKEN)) return;
      field.setAttribute('aria-label', latest.current.label);
      field.focus({ preventScroll: true });
    };
    const takeSoon = () => { window.clearTimeout(soon); soon = window.setTimeout(take, SOON_MS); };

    const done = () => {
      window.clearTimeout(over); begun = false; composing = false; tries = 0; before = '';
      field.value = ''; field.setAttribute(WAITS, '');
    };
    const page = () => [...document.querySelectorAll<HTMLTextAreaElement>('.jar-inspiration-composer .waka-compose-field')].at(-1);
    /** The caret goes over, only when the page shows every word written here. */
    const handOver = () => {
      window.clearTimeout(over);
      if (!begun) return;
      const to = page(), lastLine = field.value.slice(field.value.lastIndexOf('\n') + 1);
      const shows = to && !to.readOnly && !to.closest('[inert]') && (to.value.endsWith(lastLine) || tries++ > PATIENCE);
      if (!to || !shows) { over = window.setTimeout(handOver, SOON_MS); return; }
      const same = to.value === field.value, from = field.selectionStart, until = field.selectionEnd;
      to.focus({ preventScroll: true });
      if (same) to.setSelectionRange(from, until); else to.setSelectionRange(to.value.length, to.value.length);
      done();
    };
    const whenQuiet = () => { window.clearTimeout(over); if (begun && !composing) over = window.setTimeout(handOver, QUIET_MS); };

    const wrote = () => {
      if (!begun) {
        if (!field.value.trim() || !latest.current.here) { if (!composing) field.value = ''; return; }
        /* some input methods keep the "/" key to themselves until it is a letter */
        if (field.value === '/') { field.value = ''; latest.current.onFind(); return; }
        if (latest.current.busy) return;
        const note = latest.current.begin();
        if (note === null) return;
        begun = true; field.setAttribute(WAITS, HAS);
        before = note;
      }
      latest.current.onWords(before.trim() ? `${before.trimEnd()}\n\n${field.value}` : field.value);
      whenQuiet();
    };
    const key = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (begun) { if (event.key === 'Meta' || event.key === 'Control') handOver(); return; }
      if (event.key === 'Enter' || event.key === ' ') event.preventDefault();
    };
    /* A key let go after a finished syllable: the next one, if this key began
       one, has begun by now (both come of the same key going down). */
    const keyLetGo = () => { if (begun && !composing) handOver(); };
    const left = () => {
      window.setTimeout(() => {
        if (document.activeElement === field || !document.hasFocus()) return;
        if (begun) { const at = document.activeElement; if (!at?.matches('input, textarea, select')) page()?.focus({ preventScroll: true }); }
        done();
      });
    };
    field.addEventListener('compositionstart', () => { composing = true; window.clearTimeout(over); });
    field.addEventListener('compositionend', () => { composing = false; whenQuiet(); });
    field.addEventListener('input', wrote);
    field.addEventListener('keydown', key);
    field.addEventListener('keyup', keyLetGo);
    field.addEventListener('blur', left);
    /* home remembers the control that last had focus, and this is not one */
    field.addEventListener('focusin', event => event.stopPropagation());

    const moved = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      if (!mouse || document.activeElement === document.body) { mouse = true; if (!down) takeSoon(); }
    };
    const pressed = () => { down = true; };
    const released = () => { down = false; takeSoon(); };
    const tabbed = (event: KeyboardEvent) => { if (event.key === 'Tab') mouse = false; };
    window.addEventListener('pointermove', moved, { passive: true });
    window.addEventListener('pointerdown', pressed, true);
    window.addEventListener('pointerup', released, true);
    window.addEventListener('pointercancel', released, true);
    window.addEventListener('dragend', released, true);
    window.addEventListener('keydown', tabbed, true);
    document.addEventListener('focusout', takeSoon);
    document.addEventListener('selectionchange', takeSoon);
    changed.current = () => {
      if (!latest.current.here && !begun && document.activeElement === field) field.blur();
      if (field.value && !begun && !latest.current.busy) wrote();
      takeSoon();
    };
    changed.current();
    return () => {
      window.clearTimeout(soon); window.clearTimeout(over); changed.current = () => {};
      window.removeEventListener('pointermove', moved);
      window.removeEventListener('pointerdown', pressed, true);
      window.removeEventListener('pointerup', released, true);
      window.removeEventListener('pointercancel', released, true);
      window.removeEventListener('dragend', released, true);
      window.removeEventListener('keydown', tabbed, true);
      document.removeEventListener('focusout', takeSoon);
      document.removeEventListener('selectionchange', takeSoon);
      field.remove();
    };
  }, []);
  useEffect(() => { changed.current(); }, [now.here, now.busy]);
}
