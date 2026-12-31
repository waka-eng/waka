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
 * AN ANSWER THAT DID NOT GET THERE IS KEPT AND NOT ASKED FOR AGAIN (2026-12-31). It stands on this device under
 * whose it is until the server has it, a sign-out too, and goes by itself: at the next start, in a while, when the
 * network is back, and ahead of anything else of theirs. Until it is there nothing of theirs leaves.
 *
 * WHAT CANNOT BE DONE WITHOUT waits for the answer, and is not sent after a no: a voice
 * to be written out at once.
 */
import { useSyncExternalStore } from 'react';
import { isMobileBuild } from './platform';
import { readProfileText, writeProfileText, type ProfileStorageScope } from './profile-storage';

export interface AiStanding { asks: boolean; answer: 'yes' | 'no' | null; at: string | null; /** The server's clock as it said so. */ now?: string }
export const appAsks = isMobileBuild && import.meta.env.VITE_ASK_AI === '1';

let standing: AiStanding | null = null, known = false, openedOnce = false, person = 0;
const heard = new Set<() => void>();
const change = (next: AiStanding | null) => { standing = next; for (const tell of heard) tell(); };
const listen = (tell: () => void) => { heard.add(tell); return () => { heard.delete(tell); }; };

/** Who is here now, or nobody: what was known was not theirs. */
export function forgetAi(next: ProfileStorageScope | null = null): void {
  who = next; inHand = null; person += 1; window.clearTimeout(timer); tries = 0; known = openedOnce = false; learning = null; if (standing) change(null);
}
/** What the server said of who is signed in; null when it said nothing of this. */
export function noteAi(next: AiStanding | null): void {
  /* Read before they answered, and here after it. */
  if (next && standing?.at && (next.at ?? '') < standing.at) return;
  known = true; learning = null;
  const waits = owed();
  /* A newer answer, given on another device, is the one that stands. A no gives way only to one given after it,
     and never to the one it was said over. When it was given is told by the server's clock, not by this device's, which
     may be behind: an older yes of another device would win. Where that cannot be told, the no stands. */
  if (waits && next?.at && next.at !== waits.over && (waits.answer !== 'no' || next.now !== undefined && Date.parse(next.at) > Date.parse(next.now) - (Date.now() - Date.parse(waits.said)))) settled();
  else if (waits && next) void tell().catch(() => undefined);
  if (next || standing) change(next);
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

/** Whether the phone may write their voice out by itself: not in an app that asks until it is known that they said yes. */
export const mayBeHeard = (): boolean => !needsAiYes() && !owed() && (known || !appAsks);

/** Their answer, until the server has it: when it was said, and the time of the answer it was said `over`. */
interface Waits { answer: 'yes' | 'no'; said: string; over: string | null }
let who: ProfileStorageScope | null = null, inHand: Waits | null = null, timer = 0, tries = 0, line: Promise<unknown> = Promise.resolve();
const KEPT = 'aiAnswer', PAUSES = [4_000, 15_000, 60_000, 300_000];
function owed(): Waits | null { return inHand ??= who && JSON.parse(readProfileText(who, KEPT) || 'null') as Waits | null; }
function owe(waits: Waits | null): void {
  inHand = waits;
  if (who) try { writeProfileText(who, KEPT, waits ? JSON.stringify(waits) : ''); } catch { /* held while this is open */ }
}
function settled(): void { window.clearTimeout(timer); tries = 0; owe(null); }
/** What they answered and the server does not have yet. */
export const answerWaits = (): 'yes' | 'no' | null => owed()?.answer ?? null;
export const useAnswerWaits = (): 'yes' | 'no' | null => useSyncExternalStore(listen, answerWaits);
if (typeof window !== 'undefined') window.addEventListener('online', () => { if (owed()) { tries = 0; void tell().catch(() => undefined); } });

/** Sends what waits, one after another: a no still on its way never lands on the yes that came after it. */
function tell(): Promise<void> {
  const whose = person, as = who?.profileId;
  window.clearTimeout(timer);
  const sent = line.catch(() => undefined).then(async () => {
    const waits = owed(), { putAiAnswer } = await import('./api/ai-answer');
    /* Somebody else is here by now: it is not theirs to have said. It waits for whose it is. */
    if (person !== whose) throw new AiNotAgreed();
    if (!waits) return;
    try {
      /* `as`: another tab may have signed somebody else in, and the server refuses it then. */
      const { ai } = await putAiAnswer(waits.answer, as);
      if (person !== whose) return;
      const newer = inHand !== waits ? inHand : null;
      settled(); noteAi(ai);
      if (newer) owe({ ...newer, over: ai.at });
    } catch (why) {
      if (person !== whose) throw why;
      const status = (why as { status?: number }).status ?? 0;
      if (status === 0 || status === 408 || status === 429 || status >= 500) timer = window.setTimeout(() => { void tell().catch(() => undefined); }, PAUSES[Math.min(tries++, PAUSES.length - 1)]);
      /* Refused is an answer too (switched off, or not theirs to say). Not so of a session that is over or somebody else's. */
      else if (status !== 401 && status !== 409 && inHand === waits) settled();
      change(standing && { ...standing });
      throw why;
    }
  });
  line = sent;
  return sent;
}
/** Their answer. Throws when the server does not have it: it waits then (`answerWaits`), or was refused. */
export function sayAi(answer: 'yes' | 'no'): Promise<void> {
  owe({ answer, said: new Date().toISOString(), over: standing?.at ?? null });
  return tell();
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
  const whose = person, reads = method === 'GET' || method === 'HEAD' || method === 'DELETE';
  if (owed() && !/\/auth\//.test(url) && (!reads || /[?&]q=/.test(url)))
    return tell().catch((why: unknown) => { if (owed() || person !== whose) throw why; }).then(() => { if (person !== whose) throw new AiNotAgreed(); return askBeside(url, method) ?? undefined; });
  if (reads || known && !needsAiYes() || !known && !appAsks) return null;
  const path = new URL(url, 'https://waka.invalid').pathname.replace(/^\/api(?=\/)/, '');
  if (path.startsWith('/auth/')) return null;
  const pressed = justPressed() && READ_BY_AI.some((one) => one.test(path));
  const beside = (): Promise<void> | null => {
    const asked = open ?? (needsAiYes() && standing!.answer === null && !openedOnce && pressed ? askAboutAi() : null);
    if (!needsAiYes() || !NOT_WITHOUT.test(path)) { asked?.catch(() => undefined); return null; }
    return (asked ?? Promise.resolve(false)).then((yes) => { if (!yes || person !== whose) throw new AiNotAgreed(); });
  };
  /* THE SERVER HEARS THAT THIS APP ASKS BEFORE ANYTHING OF THEIRS LEAVES IT: until then it would take them for somebody nobody asks. */
  return known ? beside() : learnAi().then(() => { if (person !== whose) throw new AiNotAgreed(); return beside(); }).then(() => undefined);
}
