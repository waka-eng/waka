/**
 * WHETHER A PROFILE HAS A CHAT THAT STILL STANDS, as the web last heard it.
 *
 * Home draws its round Chat with nothing saved only when an earlier chat can
 * be reached through it (2026-12-26). It never asks for this on its own:
 * `GET /api/auth/me`, which every load already makes, carries it, as does
 * a sign-in's own answer (and the cached viewer carries it across a reload,
 * so the circle is there at first paint); starting a chat or sending into one makes it true; a chat's delete
 * answers with whether one is left. Unknown reads as false: the circle is
 * not drawn until something has said a chat is there.
 */
import { useSyncExternalStore } from 'react';

const known = new Map<string, boolean>();
const listeners = new Set<() => void>();

export function noteChatStands(profileId: string, stands: boolean): void {
  if (known.get(profileId) === stands) return;
  known.set(profileId, stands);
  for (const listener of listeners) listener();
}

/** Signing out: nothing heard for one person is kept for the next. */
export function forgetChatStands(): void {
  if (!known.size) return;
  known.clear();
  for (const listener of listeners) listener();
}

export function chatStands(profileId: string | null | undefined): boolean {
  return profileId ? known.get(profileId) === true : false;
}

/** Told whenever what is known changes (the cached viewer keeps it for the next load). */
export function onChatStands(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useChatStands(profileId: string | null | undefined): boolean {
  return useSyncExternalStore(onChatStands, () => chatStands(profileId), () => false);
}
