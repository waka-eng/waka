/**
 * ═══ THE GRABBER: A PLACE LEAVES THE WAY IT CAME (navigation redesign,
 * 2026-12-06) ═══
 *
 * A place over home (Saves, a chat, the notepad) rose from the control you
 * pressed, so it goes back down the same way: a press on the grabber at its
 * top, a swipe down from it, or Escape (which the place's dialog already
 * hears). The bar it replaces was a ‹ at the bottom-left, which said "back"
 * while the place was not deeper than home but over it.
 *
 * A REAL BUTTON, NOT A DECORATION: a mouse cannot swipe, so the press is the
 * way out on a desk; the swipe is the phone's. It is named for what it does
 * ("Back") for a screen reader, which never sees the bar of light.
 *
 * A swipe of SWIPE_CLOSE_PX down from it closes the place once; the click
 * that a finished drag leaves behind is swallowed so it never closes twice.
 */
import { useRef } from 'react';

import { t, type SupportedLocale } from '../lib/locales';

/** How far down the grabber is dragged before the place goes. */
const SWIPE_CLOSE_PX = 56;

export function Grabber(props: { locale?: SupportedLocale; label?: string; onClose: () => void; className?: string }): JSX.Element {
  const from = useRef<{ id: number; y: number } | null>(null);
  const dragged = useRef(false);
  const let_go = () => { from.current = null; };
  const name = props.label ?? t(props.locale ?? 'en-US', 'worldGoBack');
  return (
    <button type="button" title={name} className={`waka-grabber${props.className ? ` ${props.className}` : ''}`} data-back="close"
      onClick={() => { if (dragged.current) { dragged.current = false; return; } props.onClose(); }}
      onPointerDown={event => { from.current = { id: event.pointerId, y: event.clientY }; dragged.current = false; event.currentTarget.setPointerCapture?.(event.pointerId); }}
      onPointerMove={event => {
        const start = from.current;
        if (!start || start.id !== event.pointerId || event.clientY - start.y < SWIPE_CLOSE_PX) return;
        from.current = null; dragged.current = true; props.onClose();
      }}
      onPointerUp={let_go} onPointerCancel={let_go}>
      <span className="waka-grabber-bar" aria-hidden="true" />
      <span className="sr-only">{name}</span>
    </button>
  );
}
