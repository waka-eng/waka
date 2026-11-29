/**
 * Client for the first visit and the ways back in that are not a password
 * (`packages/api/src/routes/auth-first-visit.ts`). Every call is a JSON
 * fetch with the browser's own cookie; nothing here holds a credential.
 */
import { startAuthentication, startRegistration, type PublicKeyCredentialCreationOptionsJSON, type PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser';
import type { SupportedLocale } from '../locales';
import type { ApiViewer } from './auth';
import { apiPath, deleteJson, getJson, patchJson, postJson } from './http';

export type FirstVisitConfiguration =
  | { enabled: false; passkeys?: boolean }
  | { enabled: true; saving: boolean; passkeys: boolean; emailLink: boolean; admission: { mode: 'off' | 'closed' } | { mode: 'turnstile'; siteKey: string; action: 'signup' }; limits: { saves: number } };

export const fetchFirstVisitConfiguration = (signal?: AbortSignal) =>
  getJson<FirstVisitConfiguration>(apiPath('/auth/first-visit'), 'First visit is unavailable', signal);

export const beginGuest = (preferredLocale: SupportedLocale) =>
  postJson<ApiViewer>(apiPath('/auth/guest'), { preferredLocale }, 'Could not begin');

export const updateGuestProfile = (input: { name?: string; preferredLocale?: SupportedLocale }) =>
  patchJson<ApiViewer>(apiPath('/auth/guest/profile'), input, 'Could not save your name');

/** Keep with a password: the address is proven first, by a link sent to
    it; the password is set when that link opens in this browser. */
export const keepWithPassword = (email: string, password: string) =>
  postJson<{ sent: true }>(apiPath('/auth/keep/password'), { email, password }, 'Could not send the link');

/** The platform's own prompt (Face ID, Touch ID, a security key), then the
    server's check. A guest's passkey keeps its first visit. */
export async function registerPasskey(input: { name?: string; preferredLocale?: SupportedLocale }): Promise<ApiViewer> {
  const { options } = await postJson<{ options: PublicKeyCredentialCreationOptionsJSON }>(apiPath('/auth/passkey/register/options'), input, 'Passkeys are unavailable');
  const response = await startRegistration({ optionsJSON: options });
  return postJson<ApiViewer>(apiPath('/auth/passkey/register/verify'), { response }, 'That passkey could not be checked');
}

export async function signInWithPasskey(): Promise<ApiViewer> {
  const { options } = await postJson<{ options: PublicKeyCredentialRequestOptionsJSON }>(apiPath('/auth/passkey/sign-in/options'), {}, 'Passkeys are unavailable');
  const response = await startAuthentication({ optionsJSON: options });
  return postJson<ApiViewer>(apiPath('/auth/passkey/sign-in/verify'), { response }, 'That passkey did not sign you in');
}

export const requestEmailLink = (email: string, intent: 'sign_in' | 'keep', preferredLocale: SupportedLocale) =>
  postJson<{ sent: true }>(apiPath('/auth/email-link'), { email, intent, preferredLocale }, 'Could not send the link');

export const completeEmailLink = (token: string, confirm = false) =>
  postJson<ApiViewer>(apiPath('/auth/email-link/complete'), confirm ? { token, confirm: true } : { token }, 'This link did not open');

export type ApiPasskey = { id: string; createdAt: string; lastUsedAt: string | null; synced: boolean };
export const listPasskeys = (signal?: AbortSignal) =>
  getJson<{ passkeys: ApiPasskey[] }>(apiPath('/auth/passkeys'), 'Could not read your passkeys', signal);
export const removePasskey = (id: string) =>
  deleteJson<{ ok: true }>(apiPath(`/auth/passkeys/${encodeURIComponent(id)}`), {}, 'Could not remove the passkey');
