/**
 * Client for Sign in with Apple (`packages/api/src/routes/auth-apple.ts`).
 * The web way is a departure (`components/AppleSignIn.tsx` navigates to
 * /api/auth/apple/login); the installed app's way is
 * `lib/platform/apple-sign-in.ts`. This only asks which ways a stage offers.
 */
import { ApiError, apiPath, getJson } from './http';

export interface AppleWays { web: boolean; native: boolean }

/** Null when this stage has no Apple at all (the API answers 404), and
    then no Apple button is drawn. */
export async function fetchAppleWays(signal?: AbortSignal): Promise<AppleWays | null> {
  try {
    const ways = await getJson<AppleWays>(apiPath('/auth/apple/config'), 'Apple sign in is unavailable', signal);
    return { web: ways.web === true, native: ways.native === true };
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}
