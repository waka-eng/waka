/**
 * WHETHER WHAT IS THEIRS MAY GO TO AN AI COMPANY: THE PAGE'S SIDE OF IT
 * (App Review 5.1.2(i); the server's side is `packages/api/src/lib/ai-answer.ts`).
 *
 * THE ANSWER IS THE PERSON'S AND THE SERVER'S. It comes with who is signed in
 * (`GET /auth/me`), goes when they do, and the server is where a no stops things: nothing
 * here holds a save back. An app that asks (`VITE_ASK_AI=1`, only the installed one) says so,
 * and from then on the server sends nothing of theirs until they say yes, wherever they are.
 * With the server's switch off it says nothing of this, and nobody is asked anything.
 *
 * ASKED ONCE, BY THE FIRST PRESS THAT GIVES AI SOMETHING TO READ (`askBeside`, at the one door
 * every request leaves by). What they pressed goes on beside the question. A no is an answer,
 * and so is "<": nothing asks again by itself. Settings has it, and a chat's one button.
 *
 * WHAT CANNOT BE DONE WITHOUT waits for the answer, and is not sent after a no: a voice
 * to be written out at once.
 */
import { useSyncExternalStore } from 'react';
import { isMobileBuild } from './platform';

export interface AiStanding { asks: boolean; answer: 'yes' | 'no' | null; at: string | null }
export const appAsks = isMobileBuild && import.meta.env.VITE_ASK_AI === '1';

let standing: AiStanding | null = null, known = false, openedOnce = false, person = 0;
const heard = new Set<() => void>();
const change = (next: AiStanding | null) => { standing = next; for (const tell of heard) tell(); };
const listen = (tell: () => void) => { heard.add(tell); return () => { heard.delete(tell); }; };

/** Somebody else is here now, or nobody: what was known was not theirs. */
export function forgetAi(): void { person += 1; known = openedOnce = false; learning = null; if (standing) change(null); }
/** What the server said of who is signed in; null when it said nothing of this. */
export function noteAi(next: AiStanding | null): void {
  /* Read before they answered, and here after it. */
  if (next && standing?.at && (next.at ?? '') < standing.at) return;
  known = true; learning = null; if (next || standing) change(next);
}

let learning: Promise<void> | null = null;
/** Asked of the server when a sign-in did not say it. */
export function learnAi(): Promise<void> {
  if (learning) return learning;
  const asked: Promise<void> = import('./api/ai-answer').then(({ fetchAiStanding }) => fetchAiStanding(appAsks)).then((ai) => { if (learning === asked) noteAi(ai); },
    (why: unknown) => {
      if (learning === asked) learning = null;
      /* Nobody is signed in: there is nobody to ask. */
      if ((why as { status?: number }).status !== 401) throw why;
    });
  return learning = asked;
}
export const useAi = (): AiStanding | null => useSyncExternalStore(listen, () => standing);
/** Nothing of theirs is being read, and nothing will be until they say yes. */
export const needsAiYes = (): boolean => standing !== null && standing.asks && standing.answer !== 'yes';
export const useNeedsAiYes = (): boolean => { useAi(); return needsAiYes(); };

/** Their answer, once the server has it. Throws when it does not. */
export async function sayAi(answer: 'yes' | 'no'): Promise<void> {
  const whose = person, { putAiAnswer } = await import('./api/ai-answer'), { ai } = await putAiAnswer(answer);
  /* Somebody else is here by now: it was not theirs. */
  if (person === whose) noteAi(ai);
}

/** Not a refusal of the server's: it never left. */
export class AiNotAgreed extends Error { constructor() { super('Not sent: nobody has said it may go to AI.'); this.name = 'AiNotAgreed'; } }

/** The presses that give AI something to read: a save or a change of it, a photo or a voice, what they bring in, a chat, a principle,
    and asking for a reading. Any other press asks nothing (leaving, declining, answering a friend, stopping). A road that
    is missing here is not asked about, and sends nothing either: the server is where that is held. */
const READ_BY_AI = [/^\/inspirations(\/[^/]+(\/processing\/retry)?)?$/, /^\/conversations(\/[^/]+\/(messages|replies|opener))?$/, /^\/attachments(\/|$)/,
  /^\/(harvest|principles|principles\/refresh|top-of-mind\/refresh|hunch\/another|audio\/transcribe)$/];
/** Nothing to keep if it may not be sent: a voice to be written out at once. */
const NOT_WITHOUT = /^\/audio\/transcribe$/;

type Ask = () => Promise<boolean>;
let ask: Ask | null = null, open: Promise<boolean> | null = null, came: ((page: Ask) => void) | null = null;
/** The page that asks says that it is here. */
export function asksWith(page: Ask): () => void { ask = page; came?.(page); came = null; return () => { if (ask === page) ask = null; }; }
/** It could not be loaded: whoever pressed for it is told so. */
export function askDidNotCome(): void { came?.(() => Promise.reject(new Error('The question did not load'))); came = null; }
/** Whether the page that asks is wanted: it is not loaded before. */
export const useAskWanted = (): boolean => useSyncExternalStore(listen, () => open !== null);
/** Opens the question. True: they said yes, and the server has it. */
export function askAboutAi(): Promise<boolean> {
  if (open) return open;
  openedOnce = true;
  open = (ask ? ask() : new Promise<Ask>((done) => { came = done; }).then((page) => page())).finally(() => { open = null; change(standing); });
  change(standing);
  return open;
}
/** A finger was just here. A phone that cannot say so is taken at its word that one was. */
const justPressed = () => (navigator as { userActivation?: { isActive: boolean } }).userActivation?.isActive ?? true;

/** At the door every request leaves by. Null: it leaves in the same tick. */
export function askBeside(url: string, method = 'GET'): Promise<void> | null {
  if (method === 'GET' || method === 'HEAD' || method === 'DELETE' || known && !needsAiYes() || !known && !appAsks) return null;
  const path = new URL(url, 'https://waka.invalid').pathname.replace(/^\/api(?=\/)/, '');
  if (path.startsWith('/auth/')) return null;
  const pressed = justPressed() && READ_BY_AI.some((one) => one.test(path));
  const beside = (): Promise<void> | null => {
    const asked = open ?? (needsAiYes() && standing!.answer === null && !openedOnce && pressed ? askAboutAi() : null);
    if (!needsAiYes() || !NOT_WITHOUT.test(path)) { asked?.catch(() => undefined); return null; }
    return (asked ?? Promise.resolve(false)).then((yes) => { if (!yes) throw new AiNotAgreed(); });
  };
  /* THE SERVER HEARS THAT THIS APP ASKS BEFORE ANYTHING OF THEIRS LEAVES IT: until then it would take them for somebody nobody asks. */
  return known ? beside() : learnAi().then(beside).then(() => undefined);
}
