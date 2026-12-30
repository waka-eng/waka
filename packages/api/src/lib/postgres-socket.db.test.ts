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
  const base = new URL(connection), counted = { trips: 0, url: '', /** The line goes dead under whoever is asking. */ cut: () => { for (const s of sockets) s.destroy(); } }, sockets = new Set<net.Socket>();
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

/* WHAT LEAVES TOGETHER STILL STANDS OR FALLS TOGETHER. One connection, as a warm function has. */
const table = `sent_together_${process.pid}`;
async function kept() {
  const away = await far(), sql = driver(away.url), beside = driver(connection);
  await beside.unsafe(`DROP TABLE IF EXISTS ${table}`); await beside.unsafe(`CREATE TABLE ${table}(id int PRIMARY KEY)`);
  open.push(() => beside.unsafe(`DROP TABLE IF EXISTS ${table}`));
  const put = (at: postgres.ISql, id: number) => () => at.unsafe(`INSERT INTO ${table} VALUES($1)`, [id], { prepare: true });
  const stored = async () => (await beside.unsafe(`SELECT id FROM ${table} ORDER BY id`)).map((row) => row.id as number);
  /** Which connection answers, and that it then stands idle: in no transaction left over. */
  const pid = async () => {
    const [{ pid: held }] = await sql`SELECT pg_backend_pid() AS pid` as unknown as [{ pid: number }];
    const [stands] = await beside`SELECT state FROM pg_stat_activity WHERE pid = ${held}`;
    return { pid: held, state: stands!.state as string };
  };
  return { away, sql, put, stored, pid };
}
it.each(['first', 'middle', 'last'])('one that fails (%s) takes the whole transaction with it, those behind it too', async (where) => {
  const { sql, put, stored, pid } = await kept(), was = await pid();
  await put(sql, 1)();
  const wrong = (tx: postgres.ISql) => put(tx, 1), order = { first: [0, 2, 3], middle: [2, 0, 3], last: [2, 3, 0] }[where]!;
  await expect(sql.begin(async (tx) => {
    await put(tx, 9)();
    await together(...order.map((id) => id ? put(tx, id) : wrong(tx)));
    await put(tx, 4)();
  })).rejects.toMatchObject({ code: '23505' });
  expect(await stored()).toEqual([1]);
  /* The same connection goes on, in no transaction left over. */
  expect(await pid()).toEqual({ pid: was.pid, state: 'idle' });
  await put(sql, 5)(); expect(await stored()).toEqual([1, 5]);
});
it('what is set for one transaction holds for all it asks together, and for nobody after it on that connection', async () => {
  const { sql } = await kept();
  const mine = (at: postgres.ISql) => async () => (await at`SELECT current_setting('waka_test.whose', true) AS whose`)[0]!.whose as string | null;
  const as = (who: string) => sql.begin(async (tx) => (await together(() => tx`SELECT set_config('waka_test.whose', ${who}, true)`, mine(tx), mine(tx), mine(tx))).slice(1));
  for (let turn = 0; turn < 5; turn += 1) {
    const [one, two, outside] = await Promise.all([as('one'), as('two'), mine(sql)()]);
    expect([one, two]).toEqual([['one', 'one', 'one'], ['two', 'two', 'two']]); expect(outside || null).toBeNull();
  }
});
it('one that runs out of time leaves the connection whole and nothing stored', async () => {
  const { sql, put, stored, pid } = await kept(), was = await pid();
  await expect(sql.begin((tx) => together(() => tx`SET LOCAL statement_timeout = '60ms'`, put(tx, 2), () => tx`SELECT pg_sleep(5)`, put(tx, 3)))).rejects.toMatchObject({ code: '57014' });
  expect(await stored()).toEqual([]); expect(await pid()).toEqual({ pid: was.pid, state: 'idle' });
  expect((await sql`SHOW statement_timeout`)[0]!.statement_timeout).toBe('0');
});
it('a line that goes dead under them fails them all, stores nothing, and is never used again', async () => {
  const { away, sql, put, stored, pid } = await kept(), was = await pid();
  const asked = sql.begin((tx) => together(put(tx, 2), () => { setTimeout(away.cut, 60); return tx`SELECT pg_sleep(0.3)`; }, put(tx, 3)));
  await expect(asked).rejects.toMatchObject({ code: expect.stringMatching(/CONNECTION_CLOSED|ECONNRESET/) });
  const now = await pid(); expect(now.pid).not.toBe(was.pid); expect(now.state).toBe('idle');
  await new Promise((done) => setTimeout(done, 400)); expect(await stored()).toEqual([]);
  await put(sql, 5)(); expect(await stored()).toEqual([5]);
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
