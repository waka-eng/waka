/**
 * ═══ ONE BAR FOR A CHAT AND THE CHATS LIST (2026-11-30) ════════════════════
 *
 * Founder, of the chat's corner X: "I don't like how the close of the chat is
 * on the top left when most actions are usually in the center or towards the
 * bottom. Fix that." So a chat and the list of chats leave by "Back to now"
 * in the save page's floating bar at their foot, and this is that bar: the
 * shared `NoteBar` (one look for every bar), its tools at the start, "Back to
 * now" and then the pebble (Send, or New chat) at the end. One component, so
 * the two surfaces cannot drift, and one stylesheet rule set for both
 * (`.chat-bar` in chat.css), phone and keyboard included.
 *
 * ON A NARROW PHONE THE WAY OUT SAYS LESS, NEVER NOTHING: under 420px the
 * stylesheet shows the short word (`data-short`: "Back", "돌아가기") in place
 * of the long one. The accessible name stays the full phrase, which contains
 * the short word, so speech input by what is on screen still lands.
 */
import type { ReactNode } from 'react';

import { t, type SupportedLocale } from '../lib/locales';
import { NoteBar } from './NoteBar';

export function ChatBar(props: { locale: SupportedLocale; onBack?: () => void; tools?: ReactNode; action?: ReactNode; className?: string }): JSX.Element {
  const full = t(props.locale, 'worldBackToNow');
  return <NoteBar className={`chat-bar${props.className ? ` ${props.className}` : ''}`} tools={props.tools}
    action={<>
      {props.onBack ? <button type="button" className="chat-back-now" aria-label={full} data-short={t(props.locale, 'worldBackToNowShort')} onClick={props.onBack}>
        <span className="chat-back-word">{full}</span></button> : null}
      {props.action}
    </>} />;
}
