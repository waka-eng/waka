/**
 * ═══ ONE WAY BACK: A CHEVRON IN ONE PLACE (founder, 2026-12-06) ═══════════
 *
 * Founder: "instead of back text, should we use < button for all", after
 * "so many ways to go back". Researched (docs/craft/navigation-best-
 * practices.md): Apple's own toolbar guidance is to "prefer the standard
 * symbols … and don't use a text label that says Back or Close", and what
 * made the exits feel many was that they MOVED (corners, inside pills, a
 * centred pill), not their glyph. So every surface leaves by this one
 * control: the standard chevron, 44px wide, at the LEFT END OF THE BAR
 * LINE, the same spot on every page, with or without a pill beside it.
 *
 * Its name is "Back" (돌아가기) for a screen reader, spoken by a visually
 * hidden word inside it, so the name is the button's own content.
 */
import { t, type SupportedLocale } from '../lib/locales';

export function BackChevron(props: { locale?: SupportedLocale; label?: string; onBack: () => void | Promise<unknown>; className?: string; disabled?: boolean; kind?: 'back' | 'close' }): JSX.Element {
  const label = props.label ?? t(props.locale ?? 'en-US', 'worldGoBack');
  return (
    <button type="button" className={`waka-back${props.className ? ` ${props.className}` : ''}`} data-back={props.kind}
      title={label} disabled={props.disabled} onClick={() => { void props.onBack(); }}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
        strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false"><path d="m14.5 5.5-6.5 6.5 6.5 6.5" /></svg>
      <span className="sr-only">{label}</span>
    </button>
  );
}
