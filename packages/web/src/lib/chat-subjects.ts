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
/** Signing out, and tests. */
export function forgetChatSubjects(): void { begun.clear(); gone.clear(); }
