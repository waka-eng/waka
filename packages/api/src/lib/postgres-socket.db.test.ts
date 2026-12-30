/** WHAT THIS MOCKS, AND WHY (gate G6): nothing. The real driver talks to a real
 * local database through a small proxy that holds every message as distance
 * does, and to a port where nothing answers. */
import net from 'node:net';
import postgres from 'postgres';
import { afterEach, expect, it } from 'vitest';
import { promptly } from './postgres-socket.js';
import { together } from './together.js';

const connection = process.env.DB_CONNECTION_URL!, HOLD_MS = 8;
const open: Array<() => unknown> = [];
afterEach(async () => { for (const close of open.splice(0).reverse()) await close(); });

/** The database, far away. `trips`: something said after something was heard. */
async function far() {
  const base = new URL(connection), counted = { trips: 0, url: '' }, sockets = new Set<net.Socket>();
  const server = net.createServer((client) => {
    const up = net.connect(Number(base.port || 5432), base.hostname); let heard = true;
    for (const s of [client, up]) { s.setNoDelay(); sockets.add(s); s.on('error', () => undefined); }
    client.on('data', (d) => { if (heard) counted.trips += 1; heard = false; setTimeout(() => up.write(d), HOLD_MS); });
    up.on('data', (d) => { heard = true; setTimeout(() => client.write(d), HOLD_MS); });
    client.on('close', () => up.destroy()); up.on('close', () => client.destroy());
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  open.push(() => { for (const s of sockets) s.destroy(); server.close(); });
  const url = new URL(connection); url.hostname = '127.0.0.1'; url.port = String((server.address() as net.AddressInfo).port); counted.url = url.toString();
  return counted;
}
const driver = (url: string) => { const sql = postgres(url, { max: 1, ssl: false, ...promptly(url) }); open.push(() => sql.end({ timeout: 1 })); return sql; };

it('questions handed over a moment apart make one trip', async () => {
  const away = await far(), sql = driver(away.url), ask = (n: number) => () => sql`SELECT ${n}::int AS n`;
  await ask(0)();
  const seen: number[] = [];
  /* A young connection is answered for at once whatever it is set to; it is the one in use that waits. */
  for (let n = 0; n < 40; n++) { away.trips = 0; const rows = await together(ask(1), ask(2), ask(3), ask(4)); expect(rows.map(([row]) => row!.n)).toEqual([1, 2, 3, 4]); seen.push(away.trips); }
  expect(seen.slice(20).sort((a, b) => a - b)[10], String(seen)).toBe(1);
});

it('a refused connection is said, and the next question connects again', async () => {
  const base = new URL(connection), held = net.createServer();
  await new Promise<void>((done) => held.listen(0, '127.0.0.1', done));
  const { port } = held.address() as net.AddressInfo; await new Promise((done) => held.close(done));
  const url = new URL(connection); url.hostname = '127.0.0.1'; url.port = String(port);
  const sql = driver(url.toString());
  await expect(sql`SELECT 1`).rejects.toMatchObject({ code: 'ECONNREFUSED' });
  const sockets = new Set<net.Socket>(), back = net.createServer((client) => { const up = net.connect(Number(base.port || 5432), base.hostname); for (const s of [client, up]) { sockets.add(s); s.on('error', () => undefined); } client.pipe(up).pipe(client); });
  await new Promise<void>((done) => back.listen(port, '127.0.0.1', done));
  open.push(() => { for (const s of sockets) s.destroy(); back.close(); });
  expect((await sql`SELECT 1 AS n`)[0]!.n).toBe(1);
  /* And a connection that was cut while it stood open. */
  for (const s of sockets) s.destroy();
  await new Promise((done) => setTimeout(done, 50));
  expect((await sql`SELECT 2 AS n`)[0]!.n).toBe(2);
});

it('the certificate is checked against the host that was asked for, and anything but one host is the driver’s own', async () => {
  const { socket } = promptly('postgres://waka@db.example.test:5433/waka');
  const made = socket!({ host: ['127.0.0.1'], port: [9] }); made.on('error', () => undefined); open.push(() => made.destroy());
  expect((made as unknown as { host: string }).host).toBe('127.0.0.1');
  for (const url of ['postgres:///waka', 'postgres://%2Fvar%2Frun%2Fpostgresql/waka', 'not a url']) expect(promptly(url)).toEqual({});
});
