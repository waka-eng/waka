/**
 * Client for `/api/auth` — mirrors `packages/api/src/routes/auth.ts`.
 *
 * Signing up, signing in, signing out, and the two things a session may change
 * about itself. The vocabulary is `docs/data-model.md`'s: an **account** logs
 * in, a **profile** owns memory, and `/auth/me` answers with both because a
 * session is the pairing of the two.
 *
 * The Google and CLI sign-in routes (`auth-google.ts`, `auth-cli.ts` on the
 * server) have no client helpers here: the first is a browser redirect the app
 * never fetches, and the second is for machines that are not this app.
 */

import { inTheirWords } from "../i18n/words";
import type { SupportedLocale } from "../locales";
import {
  ApiError,
  apiPath,
  patchJson,
  postJson,
  type ApiFieldErrors,
  type ApiProfileType, pressedAs } from "./http";
import { appAsks, type AiStanding } from '../ai-yes';
import { apiFetch, nativeSession, revokeRetiredNativeSessions } from './transport';
import { isMobileBuild, platformServices } from '../platform';

// ---------------------------------------------------------------------------
// Who a session is
// ---------------------------------------------------------------------------

/**
 * The auth identity: one login, one person. Everything on it answers "who
 * signed in and what may they reach", which is why the display fields live on
 * the profile instead — a person's name is a property of the memory they own,
 * and an account owns several.
 */
export interface ApiAccount {
  id: string;
  email: string;
  onboardingCompletedAt: string | null;
  isAdmin: boolean;
  /** A first visit not yet kept (`lib/api/first-visit.ts`). Such a session
      reaches only the first visit, never the world. */
  guest?: boolean;
  /** Said by `GET /auth/me` only: whether there is a password to ask for
      again before the account is deleted. */
  hasPassword?: boolean;
  /** Said by `GET /auth/me` only: Apple is a way into this account, so Apple's
      own list of apps still holds WAKA after it is deleted. */
  withApple?: boolean;
}

/** The unit that owns memory. Every session acts as exactly one of these. */
export interface ApiProfile {
  id: string;
  accountId: string;
  type: ApiProfileType;
  name: string;
  avatarUrl: string | null;
  preferredLocale: SupportedLocale;
  publicHandle: string | null;
  publicProfileEnabled: boolean;
  publicTopOfMindEnabled: boolean;
}

/** Who the session is: the account that logged in, acting as one profile. */
export interface ApiViewer {
  account: ApiAccount;
  profile: ApiProfile;
  /** Whether this profile has a chat that still stands. `GET /auth/me` and
      a sign-in's own answer say; absent elsewhere, where it means "not said". */
  hasChat?: boolean;
  /** Their answer about AI, from `GET /auth/me` alone (`lib/ai-yes.ts`); null: nobody is asked. */
  ai?: AiStanding | null;
}

/**
 * Field-level validation errors as emitted by the Hono signup handler.
 */
export interface SignupFieldErrors extends ApiFieldErrors {
  email?: string[];
  password?: string[];
  name?: string[];
}

/**
 * Field-level validation errors as emitted by the Hono login handler.
 * Distinct alias so call-sites can be specific even though the runtime
 * shape is a strict subset of `SignupFieldErrors`.
 */
export interface LoginFieldErrors extends ApiFieldErrors {
  email?: string[];
  password?: string[];
}

// ---------------------------------------------------------------------------
// Signup
// ---------------------------------------------------------------------------

export interface SignupRequest {
  email: string;
  password: string;
  name?: string;
  preferredLocale?: SupportedLocale;
  /** The code of the program link they came with: it has its own places. */
  invite?: string;
}

export interface AuthSessionResponse extends ApiViewer {
  /**
   * Session JWT. Mirrored in the httpOnly cookie; included in the body so
   * non-browser clients (CLI, e2e tests) can authenticate too. The web app
   * deliberately does NOT persist this in localStorage — the cookie is the
   * source of truth — but having it here keeps the contract symmetric.
   */
  token: string;
}

/**
 * POST /auth/signup
 *
 * Creates an email+password account, its human profile, and a session. On
 * success the server has already set the `waka_session` cookie; the returned
 * object is what the app renders itself from until the next `/auth/me`.
 *
 * Throws `ApiError` on any non-2xx response so callers get a single,
 * predictable failure path (try/catch instead of a discriminated union).
 */
export async function signup(input: SignupRequest): Promise<AuthSessionResponse> {
  return authenticate('/auth/signup', input, 'Signup failed');
}

// ---------------------------------------------------------------------------
// Login
// ---------------------------------------------------------------------------

export interface LoginRequest {
  email: string;
  password: string;
}

/**
 * POST /auth/login
 *
 * Authenticate an existing account. Server sets the `waka_session` cookie;
 * the account + acting profile are returned for UI rendering.
 */
export async function login(input: LoginRequest): Promise<AuthSessionResponse> {
  return authenticate('/auth/login', input, 'Login failed');
}

/** Changes the password without replacing the current session. */
export async function changePassword(input: { currentPassword: string; newPassword: string }): Promise<void> {
  const result = await postJson<{ ok: true } | null>(apiPath('/auth/me/password'), input, 'Password change failed');
  if (result?.ok !== true) throw new ApiError({ status: 0, message: 'Password change could not be confirmed' });
}

/** The installed app's answer to `password_first` (`lib/password-first.ts`): the
    session comes in the body and is adopted as a sign-in's is. */
export async function finishPasswordFirstInApp(waiting: string, answer: { password: string } | { without: true }): Promise<AuthSessionResponse> {
  return authenticate('/auth/password-first', { ...answer, waiting }, 'Sign-in did not finish');
}

async function authenticate(path: string, input: unknown, message: string): Promise<AuthSessionResponse> {
  const version = isMobileBuild ? nativeSession.beginChange() : 0;
  if (isMobileBuild) await (await platformServices()).credentials.remove('auth.authorization');
  const response = await inTheirWords(postJson<AuthSessionResponse>(apiPath(path), input, message));
  if (isMobileBuild) {
    if (response.profile.type !== 'human' || response.profile.accountId !== response.account.id) {
      throw new ApiError({ status: 403, message: 'Mobile sign-in requires your personal profile.' });
    }
    try { await nativeSession.adopt(response.token, version); }
    catch { void revokeRetiredNativeSessions(); throw new ApiError({ status: 0, code: 'NATIVE_SESSION_NOT_SAVED', message: 'Sign-in could not be saved securely. Please try again.' }); }
    void revokeRetiredNativeSessions();
  }
  return response;
}

// ---------------------------------------------------------------------------
// Logout
// ---------------------------------------------------------------------------

/**
 * POST /auth/logout
 *
 * Asks the server to end the session and clear its cookie, and says whether it
 * did, or was reached and did not, or was not reached. Never throws: what is on the page and the device is cleared either way,
 * and one that was not ended is owed (`sign-out-owed`). A session already dead
 * is ended; a wifi's login page answering 200 for the server is not.
 */
export async function logout(signal?: AbortSignal): Promise<"ended" | "refused" | "unheard"> {
  if (isMobileBuild) {
    await (await platformServices()).credentials.remove('auth.authorization');
    await nativeSession.clear();
    await revokeRetiredNativeSessions();
    return "ended";
  }
  try {
    const answer = await apiFetch(apiPath("/auth/logout"), { method: "POST", credentials: "include", signal });
    if (answer.status === 401 || answer.status === 204) return "ended";
    if (!answer.ok) return "refused";
    return ((await answer.json()) as { ok?: unknown } | null)?.ok === true ? "ended" : "unheard";
  } catch { return "unheard"; }
}

// ---------------------------------------------------------------------------
// Current viewer
// ---------------------------------------------------------------------------

/**
 * GET /auth/me
 *
 * Returns the account implied by the session cookie plus the profile that
 * session acts as, or `null` when the cookie is missing/invalid/expired. Used
 * by `<AuthProvider>` on mount to hydrate state from the server (the cookie is
 * httpOnly so JS cannot read it directly — the server must tell us who it
 * sees).
 *
 * A 401 response is treated as "no session" rather than an error: it's the
 * expected outcome for an anonymous visitor. Genuine network failures throw
 * `ApiError` so the caller can decide whether to retry.
 */
export async function fetchCurrentViewer(): Promise<ApiViewer | null> {
  if (isMobileBuild) void revokeRetiredNativeSessions();
  let res: Response;
  try {
    res = await apiFetch(apiPath(appAsks ? "/auth/me?asks=ai" : "/auth/me"), {
      method: "GET",
      credentials: "include",
      headers: { Accept: "application/json" },
    });
  } catch {
    throw new ApiError({
      status: 0,
      message: "Network unreachable while loading session",
    });
  }

  if (res.status === 401) return null;

  let body: unknown = null;
  let unreadable = false;
  try {
    body = await res.json();
  } catch {
    // Non-JSON response — handled below.
    unreadable = true;
  }
  /* A wifi's login page answers this with a 200 of its own. Only a 401 says
     "signed out"; this one never reached WAKA, so it is said as that. */
  if (res.ok && unreadable) throw new ApiError({ status: 0, message: "Unreadable session answer", unsaid: true });

  if (!res.ok) {
    const errorBody = (body ?? {}) as { error?: string };
    throw new ApiError({
      status: res.status,
      message:
        errorBody.error ?? `Failed to load session (HTTP ${res.status}).`,
      unsaid: typeof errorBody.error !== "string",
    });
  }

  const payload = (body ?? {}) as Partial<ApiViewer>;
  if (!payload.account || !payload.profile) return null;
  if (isMobileBuild && (payload.profile.type !== 'human' || payload.profile.accountId !== payload.account.id)) {
    await nativeSession.clear();
    throw new ApiError({ status: 403, message: 'Mobile sign-in requires your personal profile.' });
  }
  if (isMobileBuild) void revokeRetiredNativeSessions();
  return inTheirWords(Promise.resolve({ account: payload.account, profile: payload.profile, ...(typeof payload.hasChat === 'boolean' ? { hasChat: payload.hasChat } : {}), ...(payload.ai || appAsks ? { ai: payload.ai ?? null } : {}) }));
}

export interface UpdateAuthPreferencesRequest {
  preferredLocale: SupportedLocale;
}

/**
 * PATCH /auth/me/preferences
 *
 * Persists preferences that should follow the person across devices. Today
 * that is only preferredLocale, which also drives the language of everything
 * the server generates for this profile.
 */
export async function updateAuthPreferences(
  input: UpdateAuthPreferencesRequest,
  /** Whose it is: it may be sent again later. */ as?: string,
): Promise<ApiViewer> {
  return inTheirWords(patchJson<ApiViewer>(
    apiPath(`/auth/me/preferences${pressedAs(as)}`),
    input,
    "Failed to update preferences",
  ));
}

export interface UpdateAuthProfileRequest {
  name: string;
  preferredLocale: SupportedLocale;
  completeOnboarding?: boolean;
  publicHandle?: string | null;
  publicProfileEnabled?: boolean;
  publicTopOfMindEnabled?: boolean;
}

/**
 * PATCH /auth/me/profile
 *
 * The name, avatar, language and public surface all belong to the profile;
 * `completeOnboarding` is the one field here that lands on the account, which
 * is why the response carries both.
 */
export async function updateAuthProfile(
  input: UpdateAuthProfileRequest,
  /** Whose it is: it may be sent again later. */ as?: string,
): Promise<ApiViewer> {
  return inTheirWords(patchJson<ApiViewer>(
    apiPath(`/auth/me/profile${pressedAs(as)}`),
    input,
    "Failed to update profile",
  ));
}

/** `currentPassword` is asked of an account that has one (the server says
    `password_required` when it was needed and not sent). */
export async function deleteAccount(currentPassword?: string): Promise<void> {
  const res = await apiFetch(apiPath("/auth/me"), {
    method: "DELETE",
    credentials: "include",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ confirmation: "DELETE", ...(currentPassword ? { currentPassword } : {}) }),
  });
  if (!res.ok) {
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      // ignore malformed error bodies
    }
    const errorBody = (body ?? {}) as { error?: string; code?: unknown; details?: ApiFieldErrors };
    throw new ApiError({
      status: res.status,
      ...(typeof errorBody.code === "string" ? { code: errorBody.code } : {}),
      message: errorBody.error ?? `Failed to delete account (HTTP ${res.status}).`,
      unsaid: typeof errorBody.error !== "string",
      fieldErrors: errorBody.details,
    });
  }
  /* A wifi's login page says 200 to this too: nothing was erased. */
  if (/text\/html/i.test(res.headers?.get?.("content-type") ?? "")) throw new ApiError({ status: 0, message: "Unreadable answer", unsaid: true });
  if (isMobileBuild) await nativeSession.clear();
}
