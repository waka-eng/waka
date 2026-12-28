import { t, type SupportedLocale } from '../lib/locales';

/**
 * ═══ THE SIGN THAT A LINE OPENS (founder, 2026-12-28: "speech bubble 누르면
 * 이게 보이고 길게 누르면 이게 보인다는건 전혀 유저가 모를 듯ㅋㅋ") ═════════════
 *
 * One small chevron under the creature's words, and the only sign at rest:
 * no count, no preview of the saves ("now two things to read", 2026-12-27).
 * It is the control for a keyboard and a screen reader; a press anywhere on
 * the bubble's words or its empty light does the same (`useLineOpen`). It
 * turns over when the bubble is open.
 */
export function BubbleMore({ open, onToggle, locale }: { open: boolean; onToggle: () => void; locale: SupportedLocale }) {
  return <button type="button" className="jar-char-bubble-more" aria-expanded={open} aria-label={t(locale, 'worldMoreActions')} onClick={onToggle}>
    <svg width="14" height="8" viewBox="0 0 14 8" aria-hidden="true" focusable="false"><path d="M1.5 1.5 7 6.5l5.5-5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
  </button>;
}
