/**
 * One signed bundle to Google Play's INTERNAL TESTING, and to nowhere else: the track is
 * written here, not asked. Google makes a change in one piece ("an edit"): until the last
 * call nothing has changed, so a failure on the way leaves Play as it was.
 */
import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const APP = 'im.waka.app', GOOGLE = 'https://androidpublisher.googleapis.com', TOKEN = 'https://oauth2.googleapis.com/token';
const part = value => Buffer.from(JSON.stringify(value)).toString('base64url');

export async function sendToTesters({ account, bundle, send, google = GOOGLE, tokenEnd = TOKEN }) {
  if (!['draft', 'testers'].includes(send)) throw new Error('Choose draft or testers.');
  const ask = async (step, url, options) => {
    const answer = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(300_000), ...options }), text = await answer.text();
    /* Google's own sentence says what to do next ("only releases with status draft…"). */
    if (!answer.ok) { let why = ''; try { const { error } = JSON.parse(text); why = error?.message ?? error ?? ''; } catch { /* not JSON */ } throw new Error(`${step}: ${answer.status} ${String(why).slice(0, 300)}`); }
    return text ? JSON.parse(text) : {};
  };
  const now = Math.floor(Date.now() / 1000), body = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({ iss: account.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher', aud: TOKEN, iat: now, exp: now + 1800 })}`;
  const assertion = `${body}.${createSign('RSA-SHA256').update(body).sign(account.private_key, 'base64url')}`;
  const { access_token } = await ask('Signing in to Google', tokenEnd, { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }) });
  const authorization = `Bearer ${access_token}`, json = { authorization, 'content-type': 'application/json' }, edits = `androidpublisher/v3/applications/${APP}/edits`;
  const { id } = await ask('Opening an edit', `${google}/${edits}`, { method: 'POST', headers: json, body: '{}' });
  const { versionCode } = await ask('Uploading', `${google}/upload/${edits}/${id}/bundles?uploadType=media`, { method: 'POST', headers: { authorization, 'content-type': 'application/octet-stream' }, body: bundle });
  await ask('Naming the testers', `${google}/${edits}/${id}/tracks/internal`, { method: 'PUT', headers: json, body: JSON.stringify({ track: 'internal', releases: [{ versionCodes: [String(versionCode)], status: send === 'draft' ? 'draft' : 'completed' }] }) });
  await ask('Finishing', `${google}/${edits}/${id}:commit`, { method: 'POST', headers: { authorization } });
  return versionCode;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let account;
  try { account = JSON.parse(process.env.PLAY_SERVICE_ACCOUNT ?? ''); } catch { throw new Error('PLAY_SERVICE_ACCOUNT is not the file Google gave.'); }
  console.log(`Build ${await sendToTesters({ account, bundle: readFileSync(process.argv[2]), send: process.argv[3] })} is in Play's internal testing.`);
}
