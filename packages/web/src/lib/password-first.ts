/**
 * The page that asks for the password an account was made with, when Google
 * or Apple is pressed at its address (`pages/PasswordFirst.tsx`), and what
 * the installed app holds for it: Apple's own sheet answers the app, not a
 * browser, so the waiting state is in this page's memory and nowhere else.
 */
export const PASSWORD_FIRST_PATH = '/login/password';

export interface HeldInApp { waiting: string; email: string; destination: string }
let held: HeldInApp | null = null;
export function holdInApp(next: HeldInApp | null): void { held = next; }
export function heldInApp(): HeldInApp | null { return held; }

/** Off this page: where they were going, or back into the installed app. */
export function leaveFor(url: string): void { window.location.assign(url); }
