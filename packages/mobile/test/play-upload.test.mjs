/** WHAT THIS MOCKS, AND WHY (gate G6): GOOGLE PLAY and its token address, a small server
 * on this machine that answers as Google documents it. That the real one agrees is not
 * shown by this. The key is made here; the signing and the requests are real. */
import assert from 'node:assert/strict';
import { generateKeyPairSync, verify } from 'node:crypto';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { sendToTesters } from '../scripts/play-upload.mjs';

const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const account = { client_email: 'sender@example.test', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }), token_uri: 'https://elsewhere.example.test' };
async function play(answer) {
  const asked = [];
  const server = createServer(async (req, res) => { const parts = []; for await (const piece of req) parts.push(piece); const body = Buffer.concat(parts); asked.push({ to: `${req.method} ${req.url}`, body, by: req.headers.authorization });
    const [status, json] = answer(req.url) ?? [200, req.url === '/token' ? { access_token: 'given' } : req.url.endsWith('/edits') ? { id: 'e1' } : req.url.includes('/bundles') ? { versionCode: 41 } : {}]; res.statusCode = status; res.end(JSON.stringify(json)); });
  await new Promise(done => server.listen(0, '127.0.0.1', done)); const google = `http://127.0.0.1:${server.address().port}`;
  return { asked, close: () => new Promise(done => server.close(done)), send: how => sendToTesters({ account, bundle: Buffer.from('a bundle'), send: how, google, tokenEnd: `${google}/token` }) };
}
test('one bundle goes to internal testing in one edit, signed as the account', async () => {
  for (const [how, status] of [['testers', 'completed'], ['draft', 'draft']]) {
    const fake = await play(() => undefined); assert.equal(await fake.send(how), 41); await fake.close();
    const edits = '/androidpublisher/v3/applications/im.waka.app/edits';
    assert.deepEqual(fake.asked.map(one => one.to), ['POST /token', `POST ${edits}`, `POST /upload${edits}/e1/bundles?uploadType=media`, `PUT ${edits}/e1/tracks/internal`, `POST ${edits}/e1:commit`]);
    assert.equal(fake.asked[2].body.toString(), 'a bundle'); assert.ok(fake.asked.slice(1).every(one => one.by === 'Bearer given'));
    assert.deepEqual(JSON.parse(fake.asked[3].body), { track: 'internal', releases: [{ versionCodes: ['41'], status }] });
    const [head, claims, mark] = new URLSearchParams(fake.asked[0].body.toString()).get('assertion').split('.');
    assert.ok(verify('sha256', Buffer.from(`${head}.${claims}`), publicKey, Buffer.from(mark, 'base64url'))); assert.equal(JSON.parse(Buffer.from(claims, 'base64url')).aud, 'https://oauth2.googleapis.com/token');
  }
});
test("a refusal says Google's own sentence, never a key, and nothing is finished", async () => {
  const fake = await play(url => url.includes('/tracks/') ? [400, { error: { message: 'Only releases with status draft may be created on draft app.' } }] : undefined);
  await assert.rejects(fake.send('testers'), error => /400 Only releases with status draft/.test(error.message) && !/PRIVATE|given/.test(error.message)); await fake.close();
  assert.ok(!fake.asked.some(one => one.to.endsWith(':commit'))); await assert.rejects(fake.send('production'), /draft or testers/);
});
