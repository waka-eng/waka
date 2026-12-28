/** AN ANSWER GOES OUT PACKED (`lib/smaller-answers.ts`): counted in bytes, never on a clock.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). Nothing of ours: a small app answers invented text
 * through the real middleware, once through the real Lambda adapter, because packed bytes
 * that adapter took for text would reach a phone broken. `api` is the real app. */
import { gunzipSync } from 'node:zlib';
import { Hono } from 'hono';
import { handle } from 'hono/aws-lambda';
import { describe, expect, it } from 'vitest';
import { app as api } from '../index.js';
import { smallerAnswers, WORTH_PACKING } from './smaller-answers.js';

const list = { inspirations: Array.from({ length: 50 }, (_, i) => ({ id: `row-${i}`, text: `빈 시간을 먼저 떼어 놓는다 ${i}`, attachments: [], visibility: 'private' })) };
const app = new Hono();
app.use('/api/*', smallerAnswers);
app.get('/api/list', (c) => { c.header('Set-Cookie', 'a=1'); return c.json(list, 201); });
app.get('/api/small', (c) => c.json({ ok: true }));
app.get('/api/auth/me', (c) => c.json({ ...list, token: 'x' }));
app.get('/api/picture', (c) => c.body('x'.repeat(5_000), 200, { 'Content-Type': 'image/png' }));
app.get('/api/none', (c) => c.body(null, 204));
const take = { headers: { 'Accept-Encoding': 'gzip, deflate, br' } }, whole = JSON.stringify(list);

describe('an answer is packed on its way out', () => {
  it('a list leaves at under a quarter of its size, and is the same list', async () => {
    const res = await app.request('/api/list', take), bytes = new Uint8Array(await res.arrayBuffer());
    expect(res.headers.get('content-encoding')).toBe('gzip');
    expect(bytes.byteLength).toBeLessThan(Buffer.byteLength(whole) / 4);
    expect(gunzipSync(bytes).toString()).toBe(whole);
    expect([res.status, res.headers.get('content-type'), res.headers.getSetCookie()]).toEqual([201, 'application/json', ['a=1']]);
  });
  it('is whole for whoever did not ask, or refused it', async () => {
    for (const headers of [{}, { 'Accept-Encoding': 'br, gzip;q=0' }] as Record<string, string>[]) {
      const res = await app.request('/api/list', { headers });
      expect(res.headers.get('content-encoding')).toBeNull(); expect(await res.text()).toBe(whole);
    }
  });
  it('a small one, a picture and an empty one go as they are; one about signing in is never packed', async () => {
    for (const path of ['/api/small', '/api/picture', '/api/none', '/api/auth/me']) expect((await app.request(path, take)).headers.get('content-encoding'), path).toBeNull();
    expect(await (await app.request('/api/small', take)).json()).toEqual({ ok: true });
    expect(JSON.stringify({ ok: true }).length).toBeLessThan(WORTH_PACKING);
  });
  it('comes whole through the Lambda adapter', async () => {
    const event = { version: '2.0', routeKey: '$default', rawPath: '/api/list', rawQueryString: '', headers: { 'accept-encoding': 'gzip' }, isBase64Encoded: false,
      requestContext: { accountId: '', apiId: '', authentication: null, authorizer: {}, domainName: 'x', domainPrefix: '', http: { method: 'GET', path: '/api/list', protocol: 'HTTP/1.1', sourceIp: '', userAgent: '' }, requestId: '', routeKey: '$default', stage: '$default', time: '', timeEpoch: 0 } };
    const said = await handle(app)(event as never) as { body: string; isBase64Encoded: boolean };
    expect(said.isBase64Encoded).toBe(true); expect(gunzipSync(Buffer.from(said.body, 'base64')).toString()).toBe(whole);
  });
  it('stands in front of every answer of the API, which still may not be kept', async () => {
    expect(api.routes.some((route) => route.handler === smallerAnswers && route.path === '/api/*')).toBe(true);
    const res = await api.request('/api/health', take);
    expect(await res.json()).toMatchObject({ ok: true }); expect(res.headers.get('cache-control')).toBe('no-store, private'); expect(res.headers.get('vary')).toContain('Accept-Encoding');
  });
});
