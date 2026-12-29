/**
 * Client for `/api/auth/password-first` (`packages/api/src/routes/auth-password-first.ts`):
 * Google or Apple proved an address whose account was made with a password.
 * In a browser the waiting state is a cookie nobody here can read; in the
 * installed app, whose Apple sheet has no browser, it came with the refusal
 * and goes back with the answer (`lib/password-first.ts`).
 */
import { apiPath, getJson, postJson } from './http';

export type PasswordFirstAnswer = { password: string } | { without: true };
/** `inProgram`: false when there is no seat to lose. The installed app is not told, and says it. */
export interface PasswordFirstWaiting { provider: 'google' | 'apple'; email: string; inProgram?: boolean }

export function fetchPasswordFirst(signal?: AbortSignal): Promise<PasswordFirstWaiting> {
  return getJson<PasswordFirstWaiting>(apiPath('/auth/password-first'), 'The sign-in could not be read', signal);
}
/** The session is a cookie on the answer; `next` is where they were going,
    or the installed app that opened this browser. */
export async function answerPasswordFirst(answer: PasswordFirstAnswer): Promise<string> {
  return (await postJson<{ next: string }>(apiPath('/auth/password-first'), answer, 'Sign-in did not finish')).next;
}
