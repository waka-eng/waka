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
 * A CONVENTIONAL CHAT COMPOSER (founder, 2026-11-30, of the chat's quick
 * paper with a separate bar under it: "Horrible and unconventional chatting
 * experience"): ONE input pill on home's entry bar line (the shared `--bar-*`
 * tokens in system.css), the words inside it with the tools and a send arrow
 * at its end, growing upward with the words. "Back" is a quiet word on the
 * same row, to the left of the pill, never in a corner. The chats list wears
 * the same row: Back, then New chat in the pill's place.
 *
 * ONE EXIT WORD EVERYWHERE (founder, 2026-11-30: the exits were "Later" on
 * the save page and "Back to now" here; "now" was confusing): "Back"
 * (돌아가기), the same quiet word on the bar's line, on every width. Its accessible name is the word itself.
 */
import type { ReactNode } from 'react';

import { type SupportedLocale } from '../lib/locales';
import { BackChevron } from './BackChevron';
import { NoteBar } from './NoteBar';

export function ChatBar(props: { locale: SupportedLocale; onBack?: () => void; tools?: ReactNode; action?: ReactNode; className?: string;
  /** What rides on top of the words inside the pill (the attachment chips). */
  above?: ReactNode;
  /** The words: the field, inside the pill. */
  children?: ReactNode }): JSX.Element {
  return <div className={`chat-bar${props.className ? ` ${props.className}` : ''}`}>
    {props.onBack ? <BackChevron locale={props.locale} className="chat-back-now" onBack={props.onBack} /> : null}
    {/* No pill with nothing in it: a chat that cannot be written to (loading,
        unreadable, gone) stands on Back alone. */}
    {props.children || props.action ? <NoteBar className="chat-pill" above={props.above} tools={props.tools} action={props.action}>{props.children}</NoteBar> : null}
  </div>;
}
