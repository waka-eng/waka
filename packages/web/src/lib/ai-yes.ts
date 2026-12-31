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
 * A NO THAT DID NOT GET THERE IS NOT LOST AND NOT ASKED FOR AGAIN (2026-12-31). It is kept here under whose it is,
 * and goes again by itself: in a while, when the network is back, at the next start. Not over a newer
 * answer: the server's has another time then than the one this no was said over.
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

/** Who is here now, or nobody: what was known was not theirs. */
export function forgetAi(next: { account: string; profile: string } | null = null): void {
  who = next; person += 1; window.clearTimeout(timer); tries = 0; known = openedOnce = false; learning = null; if (standing) change(null);
}
/** What the server said of who is signed in; null when it said nothing of this. */
export function noteAi(next: AiStanding | null): void {
  /* Read before they answered, and here after it. */
  if (next && standing?.at && (next.at ?? '') < standing.at) return;
  known = true; learning = null;
  const no = owed();
  if (no && next && (next.answer === 'no' || next.at !== no.over)) settled();
  else if (no && next) { sendSoon(0); if (next.answer === null) next = { ...next, answer: 'no' }; }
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

/** Their no, until the server has it: `over` is the time of the answer it was said over. */
let who: { account: string; profile: string } | null = null, timer = 0, tries = 0, line: Promise<unknown> = Promise.resolve();
const PAUSES = [4_000, 15_000, 60_000, 300_000];
const place = () => (who ? `waka:ai-no:${who.account}` : null);
const inHand = new Map<string, { over: string | null }>(); // a phone that keeps nothing
function owed(): { over: string | null } | null {
  const at = place(); if (!at) return null;
  try { const kept = localStorage.getItem(at); if (kept) return JSON.parse(kept) as { over: string | null }; } catch { /* held while it is open */ }
  return inHand.get(at) ?? null;
}
function owe(over: string | null): void { const at = place(); if (!at) return; inHand.set(at, { over }); try { localStorage.setItem(at, JSON.stringify({ over })); } catch { /* the same */ } }
function settled(): void { const at = place(); window.clearTimeout(timer); tries = 0; if (!at) return; inHand.delete(at); try { localStorage.removeItem(at); } catch { /* the same */ } }
/** The account is gone, and its no with it. */
export const forgetTheirNo = (): void => settled();
/** Their no has not reached the server yet, and goes again by itself. */
export const useNoIsOnItsWay = (): boolean => useSyncExternalStore(listen, () => owed() !== null);
function sendSoon(wait: number): void {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => { if (owed()) void put('no').catch(() => undefined); }, wait);
}
if (typeof window !== 'undefined') window.addEventListener('online', () => { if (owed()) { tries = 0; sendSoon(0); } });

/** One answer after another: a no still on its way never lands on the yes that came after it. */
function put(answer: 'yes' | 'no'): Promise<void> {
  const whose = person, as = who?.profile;
  const sent = line.catch(() => undefined).then(async () => {
    /* Somebody else is here by now, or a yes was said over this no. */
    if (person !== whose || answer === 'no' && !owed() && who) return;
    try {
      const { putAiAnswer } = await import('./api/ai-answer'), { ai } = await putAiAnswer(answer, as);
      if (person === whose) { settled(); noteAi(ai); }
    } catch (why) {
      const status = (why as { status?: number }).status ?? 0;
      /* A server that says no to it is asked again at the next start; one that did not hear it, in a while. */
      if (person === whose && answer === 'no' && (status === 0 || status === 408 || status === 429 || status >= 500)) sendSoon(PAUSES[Math.min(tries++, PAUSES.length - 1)]!);
      throw why;
    }
  });
  line = sent;
  return sent;
}
/** Their answer, once the server has it. Throws when it does not; a no is kept then, and goes again by itself. */
export async function sayAi(answer: 'yes' | 'no'): Promise<void> {
  const before = owed();
  if (answer === 'no') { owe(before?.over ?? standing?.at ?? null); await toldOf(put('no')); return; }
  settled();
  try { await put('yes'); } catch (why) { if (before) { owe(before.over); sendSoon(PAUSES[0]!); } throw why; }
}
/** And whoever watches hears that it waits. Unanswered until now, it is their answer from this moment. */
async function toldOf(sent: Promise<void>): Promise<void> {
  const whose = person;
  try { await sent; } catch (why) { if (person === whose) change(standing?.answer === null ? { ...standing, answer: 'no' } : standing && { ...standing }); throw why; }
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
