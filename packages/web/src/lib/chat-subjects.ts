/**
 * ═══ THE CHAT THAT STANDS ON A LINE OR A SAVE (founder, 2026-12-28) ═══════
 *
 * "이거 누르면 대화 이어가는줄 알았는데 아니라 좀 놀랐도": pressing the chat
 * under a sentence already talked about opened a new, empty chat. The server
 * says which chat stands on a line (`ApiTopOfMindEntry.chatId`), but home
 * read that before the chat began, so a chat begun or deleted on this page is
 * remembered here and wins over what was read. Memory only: a reload asks
 * the server again. Keyed by the profile, and by the line's words (a line
 * gets a new id with every reading) or the save's id.
 */
import type { ApiConversation } from './api/conversations';
import type { LineReaction } from './line-reactions';
import { whatTheyChose, type TriedToday } from './tried-today';

const begun = new Map<string, string>();
const gone = new Set<string>();
const keyOf = (profileId: string, subject: string) => `${profileId}:${subject.trim()}`;

export function noteChatOn(profileId: string, subject: string, chatId: string): void { begun.set(keyOf(profileId, subject), chatId); }
/** Deleted: not a chat to come back to, whatever was read before. */
export function forgetChat(chatId: string): void { gone.add(chatId); }
export function chatOnSubject(profileId: string | null | undefined, subject: string, read?: string | null): string | null {
  const found = (profileId ? begun.get(keyOf(profileId, subject)) : undefined) ?? read ?? null;
  return found && !gone.has(found) ? found : null;
}
/* The talk 🔥 began, as it was when they left it: home says what they chose at once, and does
   not change under their eyes when the reading is read again. */
const tried = new Map<string, TriedToday & { begunAt: number }>();
export function noteTried(profileId: string, chat: ApiConversation): void {
  const line = chat.opening?.available ? chat.opening.ask : undefined;
  if (!line || (chat.messageWindowStart ?? 1) > 1) return;
  const chose = whatTheyChose(chat.messages.flatMap(row => row.role === 'user' ? [row.content] : []));
  if (chose) tried.set(keyOf(profileId, line), { id: chat.id, ...chose, begunAt: Date.parse(chat.createdAt) });
}
/** Two clocks, and the press can be kept after the talk it began. */
const TOGETHER_MS = 60_000;
/** That talk, for this press of 🔥 and no earlier one. */
export function triedOn(profileId: string | null | undefined, subject: string, felt: LineReaction): TriedToday | null {
  const here = profileId ? tried.get(keyOf(profileId, subject)) : undefined;
  const found = here && here.begunAt >= Date.parse(felt.at) - TOGETHER_MS ? here : felt.tried;
  return found && !gone.has(found.id) ? { id: found.id, said: found.said } : null;
}
/** Signing out, and tests. */
export function forgetChatSubjects(): void { begun.clear(); gone.clear(); tried.clear(); }
