/**
 * ═══ ONE BAR FOR A CHAT AND THE CHATS LIST (2026-11-30) ════════════════════
 *
 * Founder, of the chat's corner X: "I don't like how the close of the chat is
 * on the top left when most actions are usually in the center or towards the
 * bottom. Fix that." So a chat and the list of chats leave by a quiet way out
 * in the save page's floating bar at their foot, and this is that bar: the
 * shared `NoteBar` (one look for every bar), its tools at the start, "Back to
 * now" and then the pebble (Send, or New chat) at the end. One component, so
 * the two surfaces cannot drift, and one stylesheet rule set for both
 * (`.chat-bar` in chat.css), phone and keyboard included.
 *
 * ONE EXIT WORD EVERYWHERE (founder, 2026-11-30: the exits were "Later" on
 * the save page and "Back to now" here; "now" was confusing): "Back"
 * (돌아가기), the same quiet word in the same place, just before the bar's
 * primary act, on every width. Its accessible name is the word itself.
 */
import type { ReactNode } from 'react';

import { t, type SupportedLocale } from '../lib/locales';
import { NoteBar } from './NoteBar';

export function ChatBar(props: { locale: SupportedLocale; onBack?: () => void; tools?: ReactNode; action?: ReactNode; className?: string }): JSX.Element {
  return <NoteBar className={`chat-bar${props.className ? ` ${props.className}` : ''}`} tools={props.tools}
    action={<>
      {props.onBack ? <button type="button" className="chat-back-now" onClick={props.onBack}>{t(props.locale, 'worldGoBack')}</button> : null}
      {props.action}
    </>} />;
}
