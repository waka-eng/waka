/** WHAT THEY CHOSE IN THE TALK 🔥 BEGAN, kept for home (`chat-subjects`). By itself, because
 * finding it reads every hard and weary word there is, and only a talk needs that. */
import type { ApiConversation } from './api/conversations';
import { keepTried } from './chat-subjects';
import { whatTheyChose } from './tried-today';

export function noteTried(profileId: string, chat: ApiConversation): void {
  const line = chat.opening?.available ? chat.opening.ask : undefined;
  if (!line || (chat.messageWindowStart ?? 1) > 1) return;
  const chose = whatTheyChose(chat.messages.flatMap(row => row.role === 'user' ? [row.content] : []));
  if (chose) keepTried(profileId, line, { id: chat.id, ...chose, begunAt: Date.parse(chat.createdAt) });
}
