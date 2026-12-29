/**
 * A SIGN-OUT THE SERVER NEVER HEARD IS OWED (2026-12-29).
 *
 * The session is a cookie no script can touch: only the server ends it. With
 * no network "Sign out" cleared the page and nothing else, so the next opening
 * signed them in again, for whoever held the device. A mark stands on the
 * device from the press until the server has answered; while it stands nobody
 * is asked who is signed in and nobody's things are shown (`auth-context`).
 *
 * IT NEVER ENDS A NEW SESSION. A sign-in stops the call on its way, waits for
 * one of another tab, and takes the mark with it when it succeeds. Google and
 * Apple answer with a cookie this page never sees, so the old session is ended
 * before setting off. Nor does it lock anybody out: the sign-in door stands
 * whether or not the call gets through.
 */
import { logout } from "./api";

const MARK = "waka.auth.signOutOwed";
/** A hall's wifi can take a request and never answer. */
const ANSWER_MS = 8_000;

let unkept: string | null = null; /* a device that keeps nothing: owed while this page stands */
const mark = (): string | null => { try { return localStorage.getItem(MARK) ?? unkept; } catch { return unkept; } };
export const signOutOwed = (): boolean => mark() !== null;

export function oweSignOut(): void {
  unkept = crypto.randomUUID();
  try { localStorage.setItem(MARK, unkept); unkept = null; } catch { /* held above */ }
}

let going: { done: Promise<boolean>; stop: AbortController } | null = null, signingIn = 0, reached = false;
/** An ending and a sign-in never overlap, tabs too: an old answer could take the new cookie with it. */
const alone = <T>(work: () => Promise<T>): Promise<T> => {
  const locks = typeof navigator === "undefined" ? undefined : navigator.locks;
  return locks ? locks.request("waka-session", work) as Promise<T> : work();
};

/** End the session that is owed its end. True when none is owed any more; false when it could not be done now. */
export function endOwedSession(): Promise<boolean> {
  if (!signOutOwed()) return Promise.resolve(true);
  if (signingIn) return Promise.resolve(false);
  if (going) return going.done;
  const stop = new AbortController();
  const done = alone(async () => {
    const owed = mark(); /* read again: a sign-in in another tab may have taken it */
    if (!owed || stop.signal.aborted) return;
    const timer = setTimeout(() => stop.abort(), ANSWER_MS);
    const answer = await logout(stop.signal).catch(() => "unheard" as const);
    clearTimeout(timer); reached = answer === "refused";
    if (answer === "ended" && !stop.signal.aborted && mark() === owed) clear();
  }).catch(() => undefined).then(() => { if (going?.stop === stop) going = null; return !signOutOwed(); });
  going = { done, stop };
  return done;
}
function clear(): void { unkept = null; try { localStorage.removeItem(MARK); } catch { /* unreadable storage held none */ } }

/** A sign-in is being tried: an ending still on its way stops. */
export async function whileSigningIn<T>(work: () => Promise<T>): Promise<T> {
  signingIn += 1; going?.stop.abort();
  try { return await alone(async () => { const made = await work(); clear(); return made; }); } finally { signingIn -= 1; }
}
/** Off to Google or Apple. False when the server cannot be reached: there is
    nowhere to go, and coming back would open the old session. A server that
    is there and will not end it keeps nobody out. */
export async function setOffToSignIn(): Promise<boolean> {
  if (await endOwedSession()) return true;
  if (reached) clear();
  return reached;
}

/** Another tab pressed Sign out. */
export function watchSignOut(heard: () => void): () => void {
  const news = (event: StorageEvent) => { if (event.key === MARK && event.newValue) heard(); };
  window.addEventListener("storage", news);
  return () => window.removeEventListener("storage", news);
}
