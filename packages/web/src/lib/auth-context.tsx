/**
 * Auth context + provider.
 *
 * Single source of truth for "who is this session?" inside the React tree.
 * Wraps the app at the router root so any page (Login, Surface, Profile, ...)
 * can call `useAuth()` instead of duplicating fetch logic.
 *
 * The answer has two halves and they are kept apart on purpose: the
 * **account** is the login (email, admin, whether onboarding is done), and the
 * **profile** is the memory this session acts as (name, avatar, language,
 * public handle). One account owns several profiles, so a display name is a
 * property of the profile and never of the account.
 *
 * Storage strategy
 * ----------------
 * The httpOnly `waka_session` cookie set by the API is the SECURITY source
 * of truth — JS cannot read it, and only the server can validate it. We
 * mirror the viewer into `localStorage` only as a reload hint. On mount we
 * always re-validate with the server via `GET /auth/me`; if the server cannot
 * confirm a session, the cached viewer is dropped and the route guard sends
 * the visitor to /login.
 *
 * The cache is therefore an *optimistic hint*, never a credential. Anything
 * that requires authority (loading captures, calling write endpoints) still
 * depends on the cookie reaching the API.
 *
 * Hooks
 * -----
 *   - `useAuth()`        → full context (viewer, loading, login, signup, ...)
 */

import { appAsks, forgetAi, learnAi, noteAi } from "./ai-yes";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {forgetChatSubjects} from './chat-subjects';
import {chatStands, forgetChatStands, noteChatStands, onChatStands} from './chat-stands';
import {clearUnsentDrafts} from './draft-eviction';
import {unregisterNoticesForSignOut} from './notices';
import {setInspirationSnapshotOwner} from './inspiration-snapshots';
import { endOwedSession, oweSignOut, signOutOwed, watchSignOut, whileSigningIn } from './sign-out-owed';
import type { ReactNode } from "react";

import {
  ApiError,
  fetchCurrentViewer,
  login as apiLogin,
  deleteAccount as apiDeleteAccount,
  logout as apiLogout,
  signup as apiSignup,
  updateAuthPreferences,
  updateAuthProfile,
} from "./api";
import type {
  ApiAccount,
  ApiProfile,
  ApiViewer,
  LoginRequest,
  SignupRequest,
} from "./api";
import { normalizeSupportedLocale, writeStoredLocale } from "./locales";
import type { SupportedLocale } from "./locales";
import { isMobileBuild } from './platform';
import { sessionHeldHere } from './api/transport';
import { resetAnalyticsIdentity } from './analytics';
import { reportSeasonZone } from './season-zone';
import { useAgainByItself } from "./again-by-itself";
import {ThumbnailProvider} from './thumbnail-reads';

// ---------------------------------------------------------------------------
// Storage helpers
// ---------------------------------------------------------------------------

/**
 * Namespaced localStorage key. The `waka.` prefix prevents collisions with
 * any other app sharing the same origin (matters for `sst dev` where the
 * Vite server hosts more than just this React tree).
 */
const STORAGE_KEY = "waka.auth.viewer";

/**
 * Read the cached viewer from localStorage, defensively. Anything malformed
 * (manual edit, corrupted profile) is treated as "no cache" rather than
 * thrown — the worst case is one extra `/auth/me` round-trip on next load.
 */
function readCachedViewer(): ApiViewer | null {
  if (isMobileBuild || signOutOwed()) return null;
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ApiViewer> | null;
    const account = parsed?.account;
    const profile = parsed?.profile;
    if (
      !account ||
      !profile ||
      typeof account.id !== "string" ||
      typeof account.email !== "string" ||
      typeof profile.id !== "string" ||
      typeof profile.name !== "string"
    ) {
      return null;
    }
    return {
      account: {
        id: account.id,
        email: account.email,
        onboardingCompletedAt:
          typeof account.onboardingCompletedAt === "string"
            ? account.onboardingCompletedAt
            : null,
        isAdmin: account.isAdmin === true,
        ...(account.guest === true ? { guest: true } : {}),
      },
      profile: {
        id: profile.id,
        accountId: account.id,
        type: profile.type === "agent" ? "agent" : "human",
        name: profile.name,
        avatarUrl: typeof profile.avatarUrl === "string" ? profile.avatarUrl : null,
        preferredLocale: normalizeSupportedLocale(profile.preferredLocale),
        publicHandle:
          typeof profile.publicHandle === "string" ? profile.publicHandle : null,
        publicProfileEnabled: profile.publicProfileEnabled === true,
        publicTopOfMindEnabled: profile.publicTopOfMindEnabled === true,
      },
      ...(typeof parsed?.hasChat === "boolean" ? { hasChat: parsed.hasChat } : {}),
    };
  } catch {
    return null;
  }
}

/** Whose home this device last opened, past onboarding: a guess for what to
    ask for early (`lib/home-ahead.ts`), never proof of who is here. */
export function rememberedProfileId(): string | null {
  const cached = readCachedViewer();
  return cached?.profile.type === "human" && cached.account.onboardingCompletedAt ? cached.profile.id : null;
}

/**
 * Persist (or clear) the cached viewer. Failures here are non-fatal — Safari
 * private mode and quota-exceeded conditions both throw, and neither should
 * be allowed to block the person from logging in.
 */
/**
 * WHETHER THIS BROWSER HAS EVER BEEN SIGNED IN — one flag, no identity.
 * The door said "Welcome back." to everybody, including a person arriving
 * for the first time (audit f2afcbe2). It is kept across sign-out on
 * purpose: a person who signed out is still someone coming back. It names
 * nobody, so it is not one of the things logout must clear.
 */
const SEEN_KEY = "waka.auth.seenHere";
/* The same flag, saying one thing more: the last session here ended by itself
   (thirty days away, 180 in all, ended from another device), not by a press of
   "Sign out". The door says so until somebody signs in (2026-12-29). */
const ENDED = "ended";
export function sessionEndedHere(): boolean {
  try { return window.localStorage.getItem(SEEN_KEY) === ENDED; } catch { return false; }
}
/** In the installed app, from the press on Sign out until somebody is here again: not a session that ended by itself. */
let pressedSignOut = false;
export const signedOutByHand = (): boolean => pressedSignOut;
export function hasSignedInHere(): boolean {
  if (typeof window === "undefined") return false;
  // A cached viewer predates this flag: anyone signed in before it shipped.
  try { return ["1", ENDED].includes(window.localStorage.getItem(SEEN_KEY) ?? "") || window.localStorage.getItem(STORAGE_KEY) !== null; } catch { return false; }
}

/** An erased account is not coming back: "Good to see you again" right after
 * the delete read as if nothing had been deleted (rehearsal, 2026-12-28). */
export function forgetSignedInHere(): void {
  try { window.localStorage.removeItem(SEEN_KEY); window.localStorage.removeItem(STORAGE_KEY); } catch { /* a blocked store remembers nobody */ }
}

function writeCachedViewer(viewer: ApiViewer | null, ended = false): void {
  if (typeof window === "undefined") return;
  try {
    // A viewer arriving, or a cached one being cleared, both mean "here before".
    if (viewer || window.localStorage.getItem(STORAGE_KEY) !== null) window.localStorage.setItem(SEEN_KEY, !viewer && ended && readCachedViewer()?.account.guest === undefined && !signOutOwed() ? ENDED : "1");
    if (viewer && !isMobileBuild) {
      const { ai: _theirs, ...kept } = viewer; // the server's to say, each time
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(kept));
    } else {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // ignore — cache is best-effort
  }
}

// ---------------------------------------------------------------------------
// Context shape
// ---------------------------------------------------------------------------

export interface UpdateProfileInput {
  name: string;
  preferredLocale: SupportedLocale;
  completeOnboarding?: boolean;
  publicHandle?: string | null;
  publicProfileEnabled?: boolean;
  publicTopOfMindEnabled?: boolean;
}

export interface AuthContextValue {
  /**
   * WE COULD NOT ASK, WHICH IS NOT THE SAME AS "NOT SIGNED IN".
   *
   * Hydration drops the cached viewer whenever `/auth/me` fails, and that is
   * right and stays right: a cache is a display hint, never proof of a
   * session, and rendering protected routes off stale localStorage is the one
   * mistake this must never make. `isAuthenticated` is unchanged by this flag
   * and `RequireAuth` still sends the visitor to the door.
   *
   * What was wrong is what the door then SAID. Measured 2026-08-26: kill every
   * `/api/` request and reload, and a person with a perfectly valid session is
   * shown "Welcome back. Sign in to return to what you kept." Restore the
   * network, reload, and they are straight back in — nothing was ever wrong
   * with their account. The product asserted a fact about their session that
   * it had no way of knowing, in the one situation where a person is already
   * inclined to fear the worst.
   *
   * So: access control reads `isAuthenticated`; the door reads this to choose
   * its words. Never the other way round.
   */
  serverUnreachable: boolean;
  /**
   * SOMEBODY IS KNOWN HERE, AND WE COULD NOT ASK WHO (2026-12-29).
   *
   * The same fact as above for a person who was signed in on this device when
   * the page was opened, and it covers every way of not being told: no
   * network, a wifi's login page, a server in trouble or too busy, or no
   * answer at all. A 500 used to show them the first screen a stranger
   * meets, and a dead network the sign-in door; neither came back by itself.
   * `RequireAuth` draws one page for it that says so, and it is asked again
   * by itself (`askAgain` is the same ask, pressed) until the server says who
   * this is, or that it is nobody.
   *
   * Still never access: nothing of theirs is drawn while this is true.
   */
  unanswered: boolean;
  askAgain: () => Promise<void>;
  /** The signed-in account, or null when anonymous. */
  account: ApiAccount | null;
  /** The profile this session acts as, or null when anonymous. */
  profile: ApiProfile | null;
  /**
   * True while the initial `/auth/me` round-trip is in flight. Pages should
   * render a neutral loading state (not the login screen) during this window
   * so a signed-in person does not see a /login flash on reload.
   */
  isLoading: boolean;
  /** The account last CONFIRMED here (`/auth/me` or a sign-in answered, never
      the cached hint), and still named once it has ended. It lives this high
      because everything below is mounted anew when a session ends
      (`ArchiveRecordingBoundary`): held in the guard, it was always gone. */
  lastOwner: string | null;
  /** Convenience boolean — equivalent to `account !== null`. */
  isAuthenticated: boolean;
  /**
   * Authenticate an existing account. Throws `ApiError` on failure so the
   * caller (typically a form) can render server-side validation messages.
   */
  login: (input: LoginRequest) => Promise<ApiViewer>;
  /**
   * Create a new account. Same error contract as `login`.
   */
  signup: (input: SignupRequest) => Promise<ApiViewer>;
  /**
   * Clear the session both server-side (POST /auth/logout) and locally.
   * Web clears locally even offline. Native secure-retirement failures are
   * reported rather than falsely claiming the saved credential was removed.
   */
  logout: () => Promise<void>;
  /** The last sign-out failed and they are signed in still. It stands until `signOutHeard`, over whatever page comes next. */
  signOutFailed: boolean;
  signOutHeard: () => void;
  /**
   * Force a re-fetch from the server. Useful after mutations elsewhere in the
   * app (e.g. updating the display name).
   */
  refresh: () => Promise<ApiViewer | null>;
  /** Persist and apply the language used by the UI and by generated copy. */
  updatePreferredLocale: (preferredLocale: SupportedLocale, as?: string) => Promise<ApiViewer>;
  updateProfile: (input: UpdateProfileInput, /** whose it is, for one that may go later */ as?: string, /** between the server's yes and the page knowing of it */ first?: () => Promise<void>) => Promise<ApiViewer>;
  deleteAccount: (currentPassword?: string) => Promise<void>;
  /** Take a viewer the server just answered with (a first visit begun or
      kept, a passkey sign in) as the session's own. */
  adoptViewer: (next: ApiViewer) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

export interface AuthProviderProps {
  children: ReactNode;
}

/**
 * Mounts auth state for the React subtree. Should wrap the router so every
 * route — public or private — can read `useAuth()` without prop-drilling.
 *
 * Mount sequence:
 *   1. Hydrate synchronously from localStorage as a short-lived hint while
 *      `/auth/me` is pending. Protected routes must still wait for
 *      `isLoading` to clear before rendering authenticated data.
 *   2. Kick off `GET /auth/me` to confirm with the server. If the cookie is
 *      missing, expired, or cannot be validated, the cache is cleared.
 *   3. While that round-trip is pending, `isLoading` is true so route
 *      guards can show a spinner instead of redirecting prematurely.
 */
/** How long the first ask is waited for in silence. As long as any read. */
const ANSWER_WAIT_MS = 20_000;
/** No answer, or a server that could not give one. A 401 never gets here, and
    an error of our own making is not evidence of either. */
const couldNotAsk = (err: unknown): boolean =>
  err instanceof ApiError && (err.status === 0 || err.status === 408 || err.status === 429 || err.status >= 500);

/** Who the server says this is. A session still owed its end is ended first; until
    it has been, this is not known, and it is nobody's things that are shown. */
async function whoIsHere(): Promise<ApiViewer | null> {
  if (!isMobileBuild && !await endOwedSession()) throw new ApiError({ status: 0, code: 'sign_out_owed', message: 'Signed out here; the server has not heard yet', unsaid: true });
  return fetchCurrentViewer();
}

export function AuthProvider({ children }: AuthProviderProps): JSX.Element {
  /* The cached viewer says whether a chat stood at the last visit, so home's
     round Chat is there at first paint and does not arrive a moment later. */
  const [viewer, setViewer] = useState<ApiViewer | null>(() => {
    const cached = readCachedViewer();
    if (cached && typeof cached.hasChat === "boolean") noteChatStands(cached.profile.id, cached.hasChat);
    return cached;
  });
  useEffect(() => { resetAnalyticsIdentity(); }, [viewer?.account.id]);
  /* WHICH WAY THE SEASONS RUN HERE, for echoes' season words: one word, from
     this device, for the account holder's own profile (`season-zone.ts`). */
  const seasonProfile = viewer?.profile.type === 'human' ? viewer.profile.id : null;
  useEffect(() => { if (seasonProfile) void reportSeasonZone(seasonProfile).catch(() => undefined); }, [seasonProfile]);
  const viewerRef = useRef(viewer);
  viewerRef.current = viewer;
  const [isLoading, setIsLoading] = useState<boolean>(true);

  /**
   * Tracks whether the component is still mounted so async callbacks don't
   * call setState on an unmounted tree (StrictMode double-invoke + fast
   * navigation make this a real, not theoretical, hazard).
   */
  const aliveRef = useRef<boolean>(true);
  const authMutationRef = useRef<number>(0);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const [signOutFailed, setSignOutFailed] = useState(false), signOutHeard = useCallback(() => setSignOutFailed(false), []);

  /**
   * Centralised setter that keeps in-memory state and the localStorage
   * cache in lock-step. Every code path that mutates the viewer must go
   * through this so the two never drift.
   */
  const applyViewer = useCallback(
    (next: ApiViewer | null, options?: { countAsAuthMutation?: boolean; keepHint?: boolean; /** the server said so; nobody pressed Sign out */ ended?: boolean }): void => {
      if (options?.countAsAuthMutation !== false) {
        authMutationRef.current += 1;
      }
      if (next) { setUnanswered(false); setOwed(false); pressedSignOut = false; }
      /* It was that person's news, and nobody's after them. */
      if (next?.account.id !== viewerRef.current?.account.id) setSignOutFailed(false);
      /* Their answer about AI is theirs: it comes with them and goes with them (`ai-yes.ts`). */
      if (next?.account.id !== viewerRef.current?.account.id) forgetAi(next && { accountId: next.account.id, profileId: next.profile.id });
      if (next?.ai !== undefined) noteAi(next.ai);
      else if (next && appAsks) void learnAi().catch(() => undefined);
      setViewer(next);
      viewerRef.current = next;
      setInspirationSnapshotOwner(next?{accountId:next.account.id,profileId:next.profile.id}:null);
      /* What is cached is what is known now, not what the answer happened to
         carry: `/auth/me` and a sign-in say, and a chat begun or deleted since has
         been heard by `chat-stands`. */
      if (!options?.keepHint) writeCachedViewer(next ? { ...next, hasChat: typeof next.hasChat === "boolean" ? next.hasChat : chatStands(next.profile.id) } : null, options?.ended);
      if (!next) { forgetChatStands(); forgetChatSubjects(); }
      else if (typeof next.hasChat === "boolean") noteChatStands(next.profile.id, next.hasChat);
      if (next) {
        writeStoredLocale(normalizeSupportedLocale(next.profile.preferredLocale));
      }
    },
    [],
  );

  /** See `AuthContextValue.serverUnreachable`. Says nothing about access. */
  const [serverUnreachable, setServerUnreachable] = useState(false);
  /* Read once, as the page opened: whether somebody was signed in here. */
  const [knownHere] = useState(() => viewer !== null);
  /* THE APP KEEPS NO HINT (2026-12-29): only its protected session says somebody
     is signed in on this phone. Opened in a tunnel it took them for a stranger. */
  const heldHere = useRef<Promise<boolean> | null>(null);
  const [unanswered, setUnanswered] = useState(false);
  /* Signed out with nobody to tell: told again by itself (`sign-out-owed`). */
  const [owed, setOwed] = useState(signOutOwed);
  useEffect(() => isMobileBuild ? undefined : watchSignOut(() => { if (viewerRef.current) applyViewer(null); }), [applyViewer]);
  useEffect(() => {
    if (!isMobileBuild) return;
    const expired = () => { applyViewer(null); setServerUnreachable(false); setIsLoading(false); };
    window.addEventListener('waka:session-expired', expired);
    return () => window.removeEventListener('waka:session-expired', expired);
  }, [applyViewer]);

  /* A WEB 401 ASKS; `/auth/me` ANSWERS (docs/plans/session-expiry.md, B).
     The session ends here only when the server, asked with the current
     cookie, says signed out, a viewer is still shown, and no sign-in, sign-out
     or refresh happened while it was asked. A stale 401 therefore never ends a
     newer session, a 401 during sign-in or sign-out does nothing, and an
     unanswered check changes nothing (no "unreachable", no trapped hint).
     The clear is not an auth mutation, so an in-flight sign-in is never told
     "Sign-in changed". One check at a time; the next 401 after it asks again. */
  const checkingRef = useRef(false);
  useEffect(() => {
    if (isMobileBuild) return;
    const check = () => {
      if (checkingRef.current || !viewerRef.current) return;
      checkingRef.current = true;
      const startedAt = authMutationRef.current;
      void whoIsHere().then(fresh => {
        if (fresh || !aliveRef.current || startedAt !== authMutationRef.current || !viewerRef.current) return;
        applyViewer(null, { countAsAuthMutation: false, ended: true });
      }).catch(() => undefined).finally(() => { checkingRef.current = false; });
    };
    window.addEventListener('waka:session-check', check);
    return () => window.removeEventListener('waka:session-check', check);
  }, [applyViewer]);

  /* A TAB LEFT OPEN FOR WEEKS IS USED TOO. Only this ask gives a session its
     next thirty days (`stayLonger`, the API's `lib/session.ts`), and it is
     otherwise asked only as the page loads: so the first touch, key or return
     on a new day asks it again. */
  useEffect(() => {
    if (isMobileBuild) return;
    let asked = Date.now();
    const used = () => {
      if (document.visibilityState === "hidden" || Date.now() - asked < 86_400_000) return;
      asked = Date.now();
      window.dispatchEvent(new Event('waka:session-check'));
    };
    const ways = ["visibilitychange", "pointerdown", "keydown"];
    for (const way of ways) document.addEventListener(way, used, { passive: true });
    return () => { for (const way of ways) document.removeEventListener(way, used); };
  }, []);

  // Initial hydration: confirm the cached viewer against the server.
  useEffect(() => {
    let cancelled = false;
    const initialAuthMutation = authMutationRef.current;
    heldHere.current ??= sessionHeldHere();
    const held = heldHere.current;
    /* NOBODY IS LEFT WATCHING THREE LIGHTS (2026-12-29). The ask itself is
       never cut off, and its answer is taken whenever it comes. */
    const quiet = window.setTimeout(() => {
      void held.then(here => {
        if (cancelled || !aliveRef.current || authMutationRef.current !== initialAuthMutation) return;
        setServerUnreachable(true);
        if (knownHere || here) setUnanswered(true);
        applyViewer(null, { countAsAuthMutation: false, keepHint: true });
        setIsLoading(false);
      });
    }, ANSWER_WAIT_MS);
    (async () => {
      try {
        const fresh = await whoIsHere();
        if (cancelled || !aliveRef.current) return;
        window.clearTimeout(quiet);
        setServerUnreachable(false);
        setUnanswered(false);
        setOwed(false);
        if (authMutationRef.current === initialAuthMutation) {
          applyViewer(fresh, { countAsAuthMutation: false, ended: true });
        }
      } catch (err) {
        /* A STATUS OF 0 IS THE CLIENT SAYING IT NEVER GOT AN ANSWER — see
           `http.ts`, where every helper rethrows a dead fetch as
           `ApiError { status: 0 }`. A 401 is an answer and means signed out; a
           0 means the question was never asked. Only the second sets this. */
        window.clearTimeout(quiet);
        const noAnswer = couldNotAsk(err);
        const here = knownHere || await held;
        if (!cancelled && aliveRef.current) {
          if (here && noAnswer && authMutationRef.current === initialAuthMutation) setUnanswered(true);
          /* AN UNKNOWN ERROR IS NOT EVIDENCE THE SERVER WAS UNREACHABLE.
             This defaulted to `true` for anything that was not an `ApiError`,
             which would have put "We couldn't reach the server" in front of a
             person whose network was fine and whose session was fine — a
             crash inside `applyViewer` reads the same from here. Claiming a
             cause on no evidence is the exact mistake this flag was added to
             stop; only a status of 0, which the client sets when it never got
             an answer, is evidence of it.

             Note a 401 never reaches this catch at all: `fetchCurrentViewer`
             RETURNS null for it rather than throwing, so signed-out is
             handled above and the door greets it normally. */
          setServerUnreachable(err instanceof ApiError && err.status === 0);
        }
        // The cache is only an optimistic display hint, not proof of an
        // authenticated session. If the initial server validation fails
        // before we have a fresh `/auth/me`, drop the hint rather than
        // letting RequireAuth render protected routes from stale localStorage.
        // What is dropped is who is shown; the hint on the device stays when
        // nobody could be asked, or the next load would take them for a
        // stranger (`unanswered`).
        if (cancelled || !aliveRef.current) return;
        if (authMutationRef.current === initialAuthMutation) {
          applyViewer(null, { countAsAuthMutation: false, keepHint: noAnswer });
        }
      } finally {
        if (!cancelled && aliveRef.current) setIsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      window.clearTimeout(quiet);
    };
  }, [applyViewer, knownHere]);

  /* ASKED AGAIN BY ITSELF. An ask that is not answered changes nothing; one
     overtaken by a sign-in is dropped. */
  const askAgain = useCallback(async (): Promise<void> => {
    const startedAt = authMutationRef.current;
    try {
      const fresh = await whoIsHere();
      if (!aliveRef.current || startedAt !== authMutationRef.current) return;
      setServerUnreachable(false);
      setUnanswered(false);
      setOwed(false);
      applyViewer(fresh, { countAsAuthMutation: false, ended: true });
    } catch { /* still nobody to ask */ }
  }, [applyViewer]);
  useAgainByItself(unanswered || owed, askAgain);

  /* A CHAT BEGUN OR THE LAST ONE DELETED is kept for the next load too, so
     its first paint is right before the server has answered. */
  useEffect(() => onChatStands(() => {
    const current = viewerRef.current;
    if (current) writeCachedViewer({ ...current, hasChat: chatStands(current.profile.id) });
  }), []);

  const login = useCallback(
    async (input: LoginRequest): Promise<ApiViewer> => {
      const startedAt = ++authMutationRef.current;
      const { account, profile, hasChat } = await whileSigningIn(() => apiLogin(input));
      if (!aliveRef.current || startedAt !== authMutationRef.current) throw new ApiError({ status: 409, message: 'Sign-in changed. Please try again.' });
      /* THE SERVER ANSWERED, so whatever the door was told earlier is stale.
         Without this the flag survived the whole page session: a person who
         hit a dead network, signed in once it came back, then signed out
         again, met "We couldn't reach the server" on a door that had just
         worked twice. Cleared wherever a round trip actually resolves —
         `logout` is deliberately not one of those, because it wipes state
         first and swallows its own network errors by design. */
      setServerUnreachable(false);
      /* A sign-in on this page has no load after it, so its own answer says
         whether a chat stands (home's round Chat with nothing saved). */
      const next: ApiViewer = { account, profile, ...(typeof hasChat === "boolean" ? { hasChat } : {}) };
      applyViewer(next);
      return next;
    },
    [applyViewer],
  );

  const adoptViewer = useCallback((next: ApiViewer): void => {
    setServerUnreachable(false);
    applyViewer({ account: next.account, profile: next.profile, ...(typeof next.hasChat === "boolean" ? { hasChat: next.hasChat } : {}) });
  }, [applyViewer]);

  const signup = useCallback(
    async (input: SignupRequest): Promise<ApiViewer> => {
      const startedAt = ++authMutationRef.current;
      const { account, profile } = await whileSigningIn(() => apiSignup(input));
      if (!aliveRef.current || startedAt !== authMutationRef.current) throw new ApiError({ status: 409, message: 'Sign-in changed. Please try again.' });
      setServerUnreachable(false);
      const next: ApiViewer = { account, profile };
      applyViewer(next);
      return next;
    },
    [applyViewer],
  );

  /*
   * SIGNING OUT HAS TO TAKE THE UNSENT WORDS WITH IT.
   *
   * Draft text outlived logout in `localStorage`, so the next person at the
   * browser could read the save the previous one had not decided to keep and
   * the message they had not decided to send. `clearUnsentDrafts` is the
   * narrow version of that — see its header for what is deliberately left
   * behind, which is everything the returning owner is entitled to find.
   *
   * It hangs off `logout`, not off `applyViewer(null)`, and the difference
   * matters: hydration also clears the viewer when `/auth/me` cannot be
   * reached, and that is a person with a dead network and a valid session, not
   * a person leaving. Evicting there would delete a draft as a consequence of
   * bad wifi.
   *
   * The two platforms clear at different moments for the same reason they log
   * out differently. Web wipes local state first and treats the server round
   * trip as best-effort, so the drafts go with that wipe. Native reports a
   * failed secure retirement instead of claiming a logout that did not happen,
   * so it clears only once `apiLogout()` has resolved — a person still signed
   * in because the keychain write failed must not already have lost what they
   * were typing.
   *
   * IT IS AWAITED, because the save box also keeps photographs and voice
   * recordings in IndexedDB and emptying those is a transaction rather than a
   * synchronous write. `clearUnsentDrafts` does all of its `localStorage` work
   * before it returns a promise at all and bounds the asynchronous half with
   * its own deadline, so awaiting here can delay a logout but can never hold
   * one open — see that module's header for the reasoning on both halves.
   */
  const logout = useCallback(async (): Promise<void> => {
    setSignOutFailed(false);
    resetAnalyticsIdentity();
    const leaving = viewer
      ? { accountId: viewer.account.id, profileId: viewer.profile.id }
      : null;
    // Wipe local state FIRST so the UI updates immediately even if the
    // network call hangs. The server is told after; where it cannot be, that
    // is owed, and the session is ended before anybody is asked for again.
    if (isMobileBuild) {
      // Native invalidation is emitted after durable retirement, before the
      // server round trip. A failed secure write must not claim successful logout.
      pressedSignOut = true;
      /* THEIR WORDS GO AS THE SESSION ENDS (2026-12-31), before the server is told and the
         phone lets go of its notices: seconds in which the app may be closed, or somebody
         else sign in. A sign-out that failed ends no session and clears nothing. */
      let evicted: Promise<void> | undefined;
      const forget = () => { evicted ??= clearUnsentDrafts(leaving, viewerRef.current !== null && viewerRef.current.account.id !== leaving?.accountId); };
      window.addEventListener('waka:session-expired', forget);
      /* `evicted`: the session did end, and only something after that failed. The rest of leaving is still done. */
      try { await apiLogout(); } catch (failed) { if (!evicted) { pressedSignOut = viewerRef.current === null; if (aliveRef.current && leaving && viewerRef.current?.account.id === leaving.accountId) setSignOutFailed(true); throw failed; } }
      finally { window.removeEventListener('waka:session-expired', forget); }
      forget();
      // Unregister OS push & reset installation ID after durable retirement so
      // offline logout stops lock-screen delivery immediately without touching a
      // newer sign-in that arrived while logout was finishing.
      if (viewerRef.current === null) await unregisterNoticesForSignOut(leaving?.profileId ?? null);
      await evicted;
      return;
    }
    oweSignOut();
    applyViewer(null);
    /* Started before the server round trip and awaited after it, so the
       asynchronous half of the eviction overlaps the request instead of
       delaying the cookie clear behind it. */
    const evicted = clearUnsentDrafts(leaving);
    const ended = await endOwedSession();
    if (!ended && aliveRef.current) setOwed(signOutOwed());
    await evicted;
  }, [applyViewer, viewer]);

  const refresh = useCallback(async (): Promise<ApiViewer | null> => {
    const startedAt = authMutationRef.current;
    const fresh = await whoIsHere();
    if (!aliveRef.current || startedAt !== authMutationRef.current) return fresh;
    setServerUnreachable(false);
    applyViewer(fresh);
    return fresh;
  }, [applyViewer]);

  const updatePreferredLocale = useCallback(
    async (preferredLocale: SupportedLocale, as?: string): Promise<ApiViewer> => {
      const startedAt = authMutationRef.current;
      const updated = await updateAuthPreferences({ preferredLocale }, as ?? viewerRef.current?.profile?.id);
      if (aliveRef.current && startedAt === authMutationRef.current) applyViewer(updated);
      return updated;
    },
    [applyViewer],
  );

  const updateProfile = useCallback(
    async (input: UpdateProfileInput, as?: string, first?: () => Promise<void>): Promise<ApiViewer> => {
      const startedAt = authMutationRef.current;
      const updated = await updateAuthProfile(input, as ?? viewerRef.current?.profile?.id);
      if (first) await first();
      if (aliveRef.current && startedAt === authMutationRef.current) applyViewer(updated);
      return updated;
    },
    [applyViewer],
  );

  const deleteAccount = useCallback(async (currentPassword?: string): Promise<void> => {
    const startedAt = authMutationRef.current;
    const leavingProfileId = viewerRef.current?.profile?.id ?? null;
    await apiDeleteAccount(currentPassword);
    if (isMobileBuild && aliveRef.current && startedAt === authMutationRef.current) {
      await unregisterNoticesForSignOut(leavingProfileId, true);
    }
    if (aliveRef.current && startedAt === authMutationRef.current) applyViewer(null);
  }, [applyViewer]);

  const lastOwner = useRef<string | null>(null);
  if (!isLoading && viewer) lastOwner.current = viewer.account.id;

  /**
   * Memoised so consumers using `useAuth()` only re-render when something
   * meaningful actually changes, not on every parent re-render.
   */
  const value = useMemo<AuthContextValue>(
    () => ({
      account: viewer?.account ?? null,
      profile: viewer?.profile ?? null,
      isLoading,
      lastOwner: lastOwner.current,
      isAuthenticated: viewer !== null,
      serverUnreachable,
      unanswered,
      askAgain,
      login,
      signup,
      logout,
      signOutFailed,
      signOutHeard,
      refresh,
      updatePreferredLocale,
      updateProfile,
      deleteAccount,
      adoptViewer,
    }),
    [
      viewer,
      isLoading,
      serverUnreachable,
      unanswered,
      askAgain,
      login,
      signup,
      logout,
      signOutFailed,
      signOutHeard,
      refresh,
      updatePreferredLocale,
      updateProfile,
      deleteAccount,
      adoptViewer,
    ],
  );

  return <AuthContext.Provider value={value}><ThumbnailProvider owner={!isLoading&&viewer?`${viewer.account.id}:${viewer.profile.id}`:null}>{children}</ThumbnailProvider></AuthContext.Provider>;
}

// ---------------------------------------------------------------------------
// Hooks
// ---------------------------------------------------------------------------

/**
 * Auth for callers that may legitimately render outside a provider — the
 * public profile page is reachable signed out and only wants to know whether
 * there is somewhere to send the visitor.
 */
export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext);
}

/**
 * Primary auth hook. Throws if the caller is rendered outside an
 * `<AuthProvider>` — that's a programmer bug, not a runtime condition, so a
 * loud error beats a silent `null` that crashes deeper in the tree.
 */
export function useAuth(): AuthContextValue {
  const ctx = useOptionalAuth();
  if (!ctx) {
    throw new Error(
      "useAuth() called outside <AuthProvider>. Wrap your router in <AuthProvider>.",
    );
  }
  return ctx;
}
