/**
 * NOTHING WRITTEN IN THE APP GOES TO AN AI COMPANY BEFORE THEY SAID IT MAY
 * (App Review 5.1.2(i): say plainly that personal data goes to third-party AI, name them,
 * and have a yes first). OFF until the words are the founder's: a build asks only with
 * `VITE_ASK_AI=1`, and only the installed app. The web never asks.
 *
 * ASKED BY THE PRESS THAT WOULD SEND SOMETHING, and stopped at the one door every
 * request leaves by (`api/transport.ts`), so no screen can forget. What the app sends by
 * itself is held without a question: nobody is stopped on arrival by something they did
 * not do.
 *
 * A NO IS NOT AN END. What they wrote stays where it is, as when the phone is offline, and
 * goes once they say yes. Everything that is only read, brought back, taken along, deleted
 * or answered to the program goes on. The next press that would send asks again.
 *
 * WHAT IT DOES NOT DO: what is already kept was sent under an earlier yes, or on the web,
 * and WAKA's own readings of it on the server go on. Stopping those needs the server to
 * know the answer.
 *
 * The answer is the phone's and ends when they sign out by hand or delete the account. It
 * has a number: companies that change need a new yes.
 */
import { isMobileBuild } from './platform';

export const asksAboutAi = isMobileBuild && import.meta.env.VITE_ASK_AI === '1';
const KEY = 'waka:ai-yes', WHICH = '1';
/** Not a refusal of the server's: whatever waits for a connection waits for this in the same way. */
export class AiNotAgreed extends Error { constructor() { super('Not sent: nobody has said it may go to AI.'); this.name = 'AiNotAgreed'; } }

export function mayGoToAi(): boolean { try { return localStorage.getItem(KEY) === WHICH; } catch { return said; } }
let said = false;
export function answerAi(yes: boolean): void { said = yes; try { if (yes) localStorage.setItem(KEY, WHICH); else localStorage.removeItem(KEY); } catch { /* held for as long as the app is open */ } }

/** What goes on without a yes: signing in and out, the account, the program's own questions,
    people's own ways out, and bringing back what was deleted. Anything new is held until it is put here. */
const GOES_ANYWAY = [/^\/auth\//, /^\/groups\/join$/, /^\/groups\/[^/]+\/(leave|pod-met|pod-yes|pod-step\/answer|groupings\/mine|meetings\/[^/]+\/answer)$/,
  /^\/inspirations\/deleted\/[^/]+\/restore$/, /^\/(devices\/push|people\/device)$/, /^\/people\/(chats|found)\/[^/]+\/(report|block|leave|mute)$/];
/** Whether this request would carry somebody's words, pictures or voice to where AI reads them. A search does: it is read for its meaning. */
function goesToAi(url: string, method = 'GET'): boolean {
  const at = new URL(url, 'https://waka.invalid'), path = at.pathname.replace(/^\/api(?=\/)/, ''), how = method.toUpperCase();
  if (how === 'GET' || how === 'HEAD') return at.searchParams.has('q');
  return how !== 'DELETE' && !GOES_ANYWAY.some((one) => one.test(path));
}

type Ask = () => Promise<boolean>;
let ask: Ask | null = null, open: Promise<boolean> | null = null;
/** The page that asks says that it is here. */
export function asksWith(page: Ask): () => void { ask = page; return () => { if (ask === page) ask = null; }; }
export function askAboutAi(): Promise<boolean> {
  return open ??= (ask ? ask() : Promise.resolve(false)).then((yes) => { answerAi(yes); return yes; }).finally(() => { open = null; });
}
/** A finger was just here. A phone that cannot say so asks: nothing goes unasked. */
const justPressed = () => (navigator as { userActivation?: { isActive: boolean } }).userActivation?.isActive ?? true;

/** Before anything leaves. Throws when it may not. */
export async function beforeAi(url: string, method?: string): Promise<void> {
  if (!asksAboutAi || !goesToAi(url, method) || mayGoToAi()) return;
  if (!((open || justPressed()) && await askAboutAi())) throw new AiNotAgreed();
}
