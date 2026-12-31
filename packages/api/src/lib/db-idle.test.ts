/**
 * NO TIMER CLOSES A QUIET LINE (review, 2026-12-31). A function that sleeps meets the driver's `idle_timeout` as it
 * wakes. The driver says goodbye first; where the path died meanwhile nothing answers that, and the next question
 * stands in the driver's own queue for good. Measured in `a dead path`: with the timer no answer and no failure, without
 * it a failure as soon as the silence is long enough.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. A server on this machine says what the database says at the start, and
 * then nothing more, not even goodbye. `getDb` itself connects to nobody here: only what it set is read.
 */
import net from 'node:net';
import postgres from 'postgres';
import { afterEach, expect, it, vi } from 'vitest';
import { answersToTheirAskers } from './postgres-answers.js';
import { promptly } from './postgres-socket.js';

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });
it('a function sets how long it waits to connect, and no time after which a quiet line is closed', async () => {
  vi.stubEnv('AWS_LAMBDA_FUNCTION_NAME', 'a-function'); vi.stubEnv('DB_CONNECTION_URL', 'postgres://waka:waka@127.0.0.1:1/waka'); vi.resetModules();
  const { options } = ((await import('./db.js')).getDb() as unknown as { $client: { options: { idle_timeout: unknown; connect_timeout: unknown } } }).$client;
  expect(options.connect_timeout).toBe(15); expect(options.idle_timeout, 'see the top of this file').toBeFalsy();
});

const says = (kind: string, body: Buffer) => { const head = Buffer.alloc(5); head.write(kind, 0); head.writeInt32BE(body.length + 4, 1); return Buffer.concat([head, body]); };
const READY = says('Z', Buffer.from('I')), WELCOME = Buffer.concat([says('R', Buffer.alloc(4)), READY]);
const DONE = Buffer.concat([says('1', Buffer.alloc(0)), says('t', Buffer.from([0, 0])), says('2', Buffer.alloc(0)), says('n', Buffer.alloc(0)), says('C', Buffer.from('SELECT 0\0')), READY]);
it.each([['with the timer', { idle_timeout: 0.05 }, 'no end'], ['as `db.ts` has it', {}, 'failed ETIMEDOUT']] as const)('a dead path, %s', async (_, timer, end) => {
  const sockets: net.Socket[] = []; let dead = false;
  /* `allowHalfOpen`: a path that died gives no goodbye back. */
  const server = net.createServer({ allowHalfOpen: true }, socket => { sockets.push(socket); let met = false; socket.on('error', () => undefined);
    socket.on('data', () => { if (dead) return; if (!met) { met = true; socket.write(WELCOME); } else socket.write(DONE); }); });
  await new Promise<void>(open => server.listen(0, '127.0.0.1', open));
  const url = `postgres://a:b@127.0.0.1:${(server.address() as net.AddressInfo).port}/c`;
  const client = answersToTheirAskers<postgres.Sql>(one => postgres(url, { ssl: false, fetch_types: false, prepare: false, ...timer, ...one }), { max: 1, silentMs: 250 }, promptly(url));
  try {
    expect(await client.unsafe('SELECT')).toHaveLength(0);
    dead = true; await new Promise(slept => setTimeout(slept, 150));
    const asked = client.unsafe('SELECT').then(() => 'answered', (error: { code?: string }) => `failed ${error.code}`);
    expect(await Promise.race([asked, new Promise<string>(late => setTimeout(late, 3_000, 'no end'))])).toBe(end);
  } finally { for (const socket of sockets) socket.destroy(); server.close(); void client.end({ timeout: 0 }).catch(() => undefined); }
});
