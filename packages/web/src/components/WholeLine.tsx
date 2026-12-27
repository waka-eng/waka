import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * ═══ PRESSED, THE WHOLE LINE (founder, 2026-12-26: "clicking on speech
 * bubble should reveal whole thing") ═════════════════════════════════════
 *
 * The same bubble, as tall as its words, in the middle of the screen with
 * its acts; a press anywhere puts it back. For a line too long for its
 * slot and with no saves to open (a reading written before 2026-12-26).
 * A line with saves opens them in place instead (2026-12-27, `GroundSaves`),
 * so this no longer carries saves.
 */
export function WholeLine({ text, label, onClose, children }: {
  text: string; label: string;
  onClose: () => void;
  /** The bubble's own acts, as it draws them. */
  children?: ReactNode;
}) {
  return createPortal(<div className="waka-reading-whole" role="dialog" aria-modal="true" aria-label={label} onClick={onClose}
    onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } }}>
    <div className="jar-char-bubble-body waka-reading-whole-bubble">
      <div className="waka-reading-whole-all">
        <p className="waka-reading-whole-words" tabIndex={0} ref={node => node?.focus({ preventScroll: true })}>{text}</p>
      </div>
      {children}
    </div>
  </div>, document.body);
}
