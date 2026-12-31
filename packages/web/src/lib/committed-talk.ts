/**
 * THE CHAT THEIR FIRST MESSAGE MADE, HELD UNTIL THE PAGE THAT HAS ITS ADDRESS IS ON THE SCREEN.
 *
 * It was let go whenever home was drawn with another chat open or none. Its new address is drawn in the
 * background first, and home can be drawn once more with the old one before that is shown: the row was let
 * go there, and the page came up empty, with three lights where the answer had just stood (walked, 2026-12-31).
 * So a drawing that is not shown changes nothing: `arrives` is told of what is on the screen. After that it
 * is let go as before; left and opened again, the chat is read anew.
 */
import type { ApiConversation } from './api/conversations';

export interface CommittedTalk { owner: string; row: ApiConversation; /** its page has been on the screen */ arrived?: boolean }
export function stillCommitted(held: CommittedTalk | null, owner: string, open: string | null): CommittedTalk | null {
  if (!held || held.owner !== owner) return null;
  return held.row.id === open || open === null && !held.arrived ? held : null;
}
/** From an effect: `open` is what is on the screen. Left once it was there, for home too, it is let go: opened again from the
    row it was made with, a chat showed its first two messages and nothing said since. */
export function arrives(held: CommittedTalk | null, open: string | null | undefined): CommittedTalk | null {
  if (held && held.row.id === open) held.arrived = true;
  return held?.arrived && held.row.id !== open ? null : held;
}
