/**
 * Client for the ways back in that are not a password, and the passkeys a
 * person keeps (`packages/api/src/routes/auth-first-visit.ts`). The first
 * visit's guest and keep calls went with its web screen (2026-12-15). Every call is a JSON
 * fetch with the browser's own cookie; nothing here holds a credential.
 */
import { inTheirWords } from '../i18n/words';
import { startAuthentication, type PublicKeyCredentialRequestOptionsJSON } from '@simplewebauthn/browser';
import type { ApiViewer } from './auth';
import { apiPath, deleteJson, getJson, postJson } from './http';

export type FirstVisitConfiguration =
  | { enabled: false; passkeys?: boolean }
  | { enabled: true; saving: boolean; passkeys: boolean; admission: { mode: 'off' | 'closed' } | { mode: 'turnstile'; siteKey: string; action: 'signup' }; limits: { saves: number } };

export const fetchFirstVisitConfiguration = (signal?: AbortSignal) =>
  getJson<FirstVisitConfiguration>(apiPath('/auth/first-visit'), 'First visit is unavailable', signal);

export async function signInWithPasskey(): Promise<ApiViewer> {
  const { options } = await postJson<{ options: PublicKeyCredentialRequestOptionsJSON }>(apiPath('/auth/passkey/sign-in/options'), {}, 'Passkeys are unavailable');
  const response = await startAuthentication({ optionsJSON: options });
  return inTheirWords(postJson<ApiViewer>(apiPath('/auth/passkey/sign-in/verify'), { response }, 'That passkey did not sign you in'));
}

export type ApiPasskey = { id: string; createdAt: string; lastUsedAt: string | null; synced: boolean };
export const listPasskeys = (signal?: AbortSignal) =>
  getJson<{ passkeys: ApiPasskey[] }>(apiPath('/auth/passkeys'), 'Could not read your passkeys', signal);
export const removePasskey = (id: string) =>
  deleteJson<{ ok: true }>(apiPath(`/auth/passkeys/${encodeURIComponent(id)}`), {}, 'Could not remove the passkey');
