/** What an act answers when it is not taken. The route says it; no reason that is about somebody else is ever one.
    By itself, with nothing of the server in it: a page reads words with `people-held.ts` too. */
export type Refusal = { ok: false; status: 400 | 404 | 409 | 429; code: string };
export const no = (status: Refusal["status"], code: string): Refusal => ({ ok: false, status, code });
