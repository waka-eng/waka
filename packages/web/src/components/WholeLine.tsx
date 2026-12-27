import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { GroundSaves, type GroundSaveCard } from './GroundSaves';
import type { SupportedLocale } from '../lib/locales';

/**
 * ═══ PRESSED, THE WHOLE LINE (founder, 2026-12-26: "clicking on speech
 * bubble should reveal whole thing") ═════════════════════════════════════
 *
 * The same bubble, as tall as its words, in the middle of the screen with
 * its acts; a press anywhere puts it back. Since the saves under a line
 * clamp to two lines (the same day), it holds them too, each in full and
 * one under the other, still opened by a press. One surface for the top of
 * mind and for an early guess.
 */
export function WholeLine({ text, label, saves, locale, onOpenSave, onClose, children }: {
  text: string; label: string; locale: SupportedLocale;
  saves?: readonly GroundSaveCard[]; onOpenSave?: (id: string) => void;
  onClose: () => void;
  /** The bubble's own acts, as it draws them. */
  children?: ReactNode;
}) {
  return createPortal(<div className="waka-reading-whole" role="dialog" aria-modal="true" aria-label={label} onClick={onClose}
    onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } }}>
    <div className="jar-char-bubble-body waka-reading-whole-bubble">
      <div className="waka-reading-whole-all">
        <p className="waka-reading-whole-words" tabIndex={0} ref={node => node?.focus({ preventScroll: true })}>{text}</p>
        {saves?.length ? <GroundSaves saves={saves} locale={locale} onOpen={onOpenSave} whole /> : null}
      </div>
      {children}
    </div>
  </div>, document.body);
}
