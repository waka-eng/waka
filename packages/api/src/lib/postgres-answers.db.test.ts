/**
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing of the database. The real driver
 * asks a real local database, through a small proxy that can cut the line
 * after some bytes of an answer, or stop passing answers on.
 *
 * On the transport as it was before 2026-12-31 every test here fails: by
 * somebody else's answer, a yes that comes back a no, half a transaction, or a
 * wait without end.
 */
import net from 'node:net';
import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { sql as text } from 'drizzle-orm';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { answersToTheirAskers } from './postgres-answers.js';
import { promptly } from './postgres-socket.js';
import { preparedPostgresClient } from './postgres-transport.js';
import { together } from './together.js';

const direct = process.env.DB_CONNECTION_URL!, table = `asked_${process.pid}`, SILENT = 250;
const beside = postgres(direct, { max: 1, onnotice: () => undefined });
const line = { cutAfter: Infinity, silent: false, deaf: new WeakSet<net.Socket>() }, sockets = new Set<net.Socket>();
let server: net.Server, url = '';
const close: Array<() => Promise<unknown>> = [];

beforeAll(async () => {
  await beside.unsafe(`CREATE TABLE ${table}(id int PRIMARY KEY, said text)`);
  for (let id = 0; id < 12; id += 1) await beside.unsafe(`INSERT INTO ${table} VALUES(${id}, 'said ${id}')`);
  const base = new URL(direct);
  server = net.createServer(near => {
    const far = net.connect(Number(base.port || 5432), base.hostname);
    near.on('data', d => far.write(d));
    far.on('data', d => {
      if (line.silent || line.deaf.has(far)) return;
      if (d.length < line.cutAfter) { line.cutAfter -= d.length; near.write(d); return; }
      near.write(d.subarray(0, line.cutAfter), () => { near.destroy(); far.destroy(); }); line.cutAfter = Infinity;
    });
    for (const [one, other] of [[near, far], [far, near]] as const) { sockets.add(one); one.on('error', () => undefined); one.on('close', () => { sockets.delete(one); other.destroy(); }); }
  });
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done));
  const through = new URL(direct); through.hostname = '127.0.0.1'; through.port = String((server.address() as net.AddressInfo).port); url = through.toString();
});
beforeEach(() => { line.cutAfter = Infinity; line.silent = false; });
afterEach(async () => { for (const end of close.splice(0)) await end(); });
afterAll(async () => { await beside.unsafe(`DROP TABLE ${table}`); await beside.end(); for (const s of sockets) s.destroy(); server.close(); });

const opened = (max: number, quiet: { quietMs?: number; firstMs?: number } = {}) => {
  const client = preparedPostgresClient(answersToTheirAskers(one => postgres(url, { prepare: true, ssl: false, onnotice: () => undefined, ...one }), { max, silentMs: SILENT, ...quiet }, promptly(url)));
  close.push(() => client.end({ timeout: 0 })); return client;
};
type Client = ReturnType<typeof opened>;
/** One of ten questions, each with its own words, so that each keeps a statement of its own. */
const ask = (client: Pick<Client, 'unsafe'>, who: string, id: number) => () => client.unsafe(`SELECT $1::text AS who, said FROM ${table} WHERE id = $2 /*${id}*/`, [who, id]);
const page = async (client: Client, who: string) => {
  const rows = await together(...Array.from({ length: 10 }, (_, id) => ask(client, who, id)));
  return rows.map(([row], id) => row?.who === who && row.said === `said ${id}`);
};
const right = Array<boolean>(10).fill(true);
/** Right, or said to have failed. Never wrong, and never without an end. */
const outcome = (client: Client, who: string) => Promise.race([
  page(client, who).then(rows => (rows.every(Boolean) ? 'right' : 'SOMEBODY ELSE\'S'), (error: { code?: string }) => `failed ${error.code}`),
  new Promise<string>(done => { setTimeout(done, 3000, 'NO END'); }),
]);
const forget = async (client: Client, id: number) => {
  const [kept] = await client.unsafe(`SELECT name FROM pg_prepared_statements WHERE statement LIKE '%/*${id}*/'`);
  await client.unsafe(`DEALLOCATE "${kept!.name}"`);
};

describe.each([1, 3])('with %i at once', max => {
  it('a statement gone stale in the middle fails its page, and nobody is given another answer', async () => {
    const client = opened(max), seen = new Set<string>();
    for (let turn = 0; turn < 20; turn += 1) {
      seen.add(await outcome(client, 'warm'));
      await forget(client, turn % 10).catch(() => undefined);
      for (const one of await Promise.all([outcome(client, 'one'), outcome(client, 'two')])) seen.add(one);
      /* With several lines the stale one may not have been asked yet. */
      if (max === 1) expect(await outcome(client, 'after')).toBe('right');
    }
    expect([...seen].filter(one => !/^(right|failed (26000|CONNECTION_CLOSED))$/.test(one))).toEqual([]);
  });
  it('a line cut anywhere in an answer fails what waits on it, and the next is whole', async () => {
    const client = opened(max), seen = new Set<string>();
    for (let cut = 1; cut < 1200; cut += 23) {
      expect(await page(client, 'warm')).toEqual(right);
      line.cutAfter = cut;
      for (const one of await Promise.all([outcome(client, 'one'), outcome(client, 'two')])) seen.add(one);
      line.cutAfter = Infinity; expect(await outcome(client, 'after')).toBe('right');
    }
    expect([...seen].filter(one => !/^(right|failed (CONNECTION_CLOSED|ECONNRESET|EPIPE))$/.test(one))).toEqual([]);
  });
  it('an answer that never comes is a failure, and the next question is asked elsewhere', async () => {
    const client = opened(max); await page(client, 'warm');
    line.silent = true; expect(await outcome(client, 'one')).toBe('failed ETIMEDOUT');
    line.silent = false; expect(await outcome(client, 'after')).toBe('right');
  });
  it('a value left undefined is refused alone, and those beside it get their own', async () => {
    const client = opened(max); await page(client, 'warm');
    const beside = outcome(client, 'one');
    await new Promise(done => { setImmediate(done); });
    await expect(client.unsafe(`SELECT $1::text AS who, said FROM ${table} WHERE id = $2 /*3*/`, [undefined as never, 3])).rejects.toMatchObject({ code: 'UNDEFINED_VALUE' });
    expect(await beside).toBe('right'); expect(await outcome(client, 'after')).toBe('right');
  });
});

it('a yes asked alone of a stale statement comes back a yes, on the same line', async () => {
  const client = opened(1), yes = async () => (await client.unsafe('SELECT $1::text AS who, $2::boolean AS yes, pg_backend_pid() AS pid', ['me', true]))[0]!;
  const first = await yes(); await client.unsafe('DEALLOCATE ALL');
  expect(await yes()).toEqual(first);
});
it('and through drizzle, whose rows come another way', async () => {
  const client = opened(1), db = drizzle(client), yes = () => db.select({ yes: text<boolean>`${true}::boolean`, said: text<string>`said` }).from(text.raw(table)).where(text`id = ${2}`);
  expect(await yes()).toEqual([{ yes: true, said: 'said 2' }]); await client.unsafe('DEALLOCATE ALL');
  expect(await yes()).toEqual([{ yes: true, said: 'said 2' }]);
});
it('what drizzle changes after the first question reaches the line that is open, and a list goes as one', async () => {
  const client = opened(1), at = async () => (await client.unsafe("SELECT '2026-12-31 00:00:00+00'::timestamptz AS at, $1::text AS again", [String(Math.random())], { prepare: false }))[0]!.at as unknown;
  expect(await at()).toBeInstanceOf(Date); drizzle(client); expect(typeof await at()).toBe('string');
  expect((await client`SELECT ${client.array(['a', 'b'])} AS list`)[0]).toEqual({ list: ['a', 'b'] });
});
it('a transaction whose line went is over: what it still asks is refused, and lands on nobody\'s line', async () => {
  const client = opened(1); let later!: (code: unknown) => void; const said = new Promise(done => { later = done; });
  await expect(client.begin(async tx => {
    await tx.unsafe(`INSERT INTO ${table} VALUES($1, $2)`, [100, 'first half']);
    for (const s of sockets) s.destroy();
    await tx.unsafe('SELECT $1::int', [1]).catch(() => undefined);
    /* Somebody else is on the next line by now. */
    expect(await outcome(client, 'other')).toBe('right');
    later(await tx.unsafe(`INSERT INTO ${table} VALUES($1, $2)`, [101, 'second half']).catch((error: { code: string }) => error.code));
  })).rejects.toMatchObject({ code: 'CONNECTION_CLOSED' });
  expect(await said).toBe('CONNECTION_CLOSED');
  expect(await beside.unsafe(`SELECT id FROM ${table} WHERE id >= 100`)).toHaveLength(0);
  expect(await outcome(client, 'after')).toBe('right');
});
it('a write that was on its way is never asked again', async () => {
  const client = opened(1), put = (id: number) => client.unsafe(`INSERT INTO ${table} VALUES($1, $2) RETURNING id`, [id, 'once']);
  await put(200); line.cutAfter = 1;
  await expect(put(201)).rejects.toMatchObject({ code: 'CONNECTION_CLOSED' });
  /* It was kept, and its answer was lost: asked again it would say so with 23505. */
  expect(await beside.unsafe(`SELECT id FROM ${table} WHERE id >= 200 ORDER BY id`)).toEqual([{ id: 200 }, { id: 201 }]);
  await beside.unsafe(`DELETE FROM ${table} WHERE id >= 200`);
});
it('a COMMIT with no answer ends too', async () => {
  const client = opened(1); await page(client, 'warm');
  await expect(client.begin(async tx => { await tx.unsafe('SELECT $1::int', [1]); line.silent = true; })).rejects.toMatchObject({ code: 'ETIMEDOUT' });
  line.silent = false; expect(await outcome(client, 'after')).toBe('right');
});
it('waiting for somebody\'s transaction is not silence', async () => {
  const client = opened(1); await page(client, 'warm');
  const long = client.begin(async () => { await new Promise(done => { setTimeout(done, SILENT * 6); }); return 'kept'; });
  await new Promise(done => { setTimeout(done, 20); });
  expect(await outcome(client, 'behind it')).toBe('right'); expect(await long).toBe('kept');
});
it('two in transactions leave the third line free, and a fourth waits its turn', async () => {
  const client = opened(3), pid = async (on: Pick<Client, 'unsafe'>) => (await on.unsafe('SELECT pg_backend_pid() AS pid'))[0]!.pid as number;
  let leave!: () => void; const until = new Promise<void>(done => { leave = done; }), inside: number[] = [];
  const held = [1, 2, 3].map(() => client.begin(async tx => { inside.push(await pid(tx)); await until; }));
  while (inside.length < 3) await new Promise(done => { setTimeout(done, 5); });
  expect(new Set(inside).size).toBe(3);
  const fourth = pid(client), turn = await Promise.race([fourth, new Promise(done => { setTimeout(done, 60, 'waits'); })]);
  expect(turn).toBe('waits'); leave(); await Promise.all(held); expect(inside).toContain(await fourth);
});

/** What drizzle's builder asks: rows as lists. */
const read = (client: Client, who: string, id: number) => () => client.unsafe(`select $1::text as who, said from ${table} where id = $2 /*${id}*/`, [who, id]).values();
const reads = async (client: Client, who: string, many: number) => {
  const rows = await together(...Array.from({ length: many }, (_, id) => read(client, who, id)));
  return rows.every((row, id) => row[0]![0] === who && row[0]![1] === `said ${id}`);
};
describe.each([1, 3])('waking, with %i at once', max => {
  it.each([1, 2, 10])('a page of %i reads is whole when the database went away meanwhile', async many => {
    const client = opened(max), pids = (await together(...Array.from({ length: max }, () => () => client.unsafe('SELECT pg_backend_pid() AS pid, pg_sleep($1)', [0.05])))).map(([row]) => row!.pid as number);
    await reads(client, 'warm', many);
    for (const pid of new Set(pids)) await beside.unsafe('SELECT pg_terminate_backend($1::int)', [pid]);
    expect(await reads(client, 'one', many)).toBe(true); expect(await reads(client, 'after', many)).toBe(true);
  });
  it('and when nobody says that it went: the first answer is not waited for as long as the others', async () => {
    const client = opened(max, { quietMs: 40, firstMs: 60 }); await reads(client, 'warm', 10);
    for (const s of sockets) line.deaf.add(s);
    await new Promise(done => { setTimeout(done, 60); });
    expect(await reads(client, 'one', 10)).toBe(true);
  });
});
it('a write that wakes to silence is waited for, and not asked again', async () => {
  const client = opened(1, { quietMs: 0, firstMs: 40 }), put = (id: number) => client.unsafe(`INSERT INTO ${table} VALUES($1, $2) RETURNING id`, [id, 'once']);
  await put(300); line.silent = true;
  const asked = put(301); await new Promise(done => { setTimeout(done, 120); });
  expect(await Promise.race([asked.catch(() => 'over'), new Promise(done => { setTimeout(done, 10, 'waited for'); })])).toBe('waited for');
  await expect(asked).rejects.toMatchObject({ code: 'ETIMEDOUT' }); line.silent = false;
  expect(await beside.unsafe(`SELECT id FROM ${table} WHERE id >= 300 ORDER BY id`)).toEqual([{ id: 300 }, { id: 301 }]);
  await beside.unsafe(`DELETE FROM ${table} WHERE id >= 300`);
});
it('a transaction that got no further than BEGIN begins again, and its work is done once', async () => {
  const client = opened(1); await client.begin(tx => tx.unsafe('SELECT $1::int', [1])); let times = 0;
  for (const s of sockets) line.deaf.add(s);
  const begun = client.begin(async tx => { times += 1; await tx.unsafe(`INSERT INTO ${table} VALUES($1, $2)`, [400, 'once']); });
  await new Promise(done => { setTimeout(done, 20); }); for (const s of sockets) s.destroy();
  await begun; expect(times).toBe(1);
  expect(await beside.unsafe(`DELETE FROM ${table} WHERE id = 400 RETURNING id`)).toHaveLength(1);
});
it('a stale statement among a page of reads costs a trip, not the page', async () => {
  const client = opened(1);
  for (let id = 0; id < 10; id += 1) {
    await reads(client, 'warm', 10); await forget(client, id);
    expect(await Promise.all([reads(client, 'one', 10), reads(client, 'two', 10)])).toEqual([true, true]);
  }
});
it('a SELECT of our own is asked again where it may only read, and one that writes is not done twice', async () => {
  const client = opened(1), own = (id: number) => client.unsafe(`SELECT $1::text AS who, said FROM ${table} WHERE id = $2`, ['me', id]);
  await beside.unsafe(`CREATE FUNCTION ${table}_puts(int) RETURNS int LANGUAGE sql AS 'INSERT INTO ${table} VALUES($1, ''by a function'') RETURNING id'`);
  try {
    await own(1); line.cutAfter = 1; expect((await own(2))[0]).toEqual({ who: 'me', said: 'said 2' });
    const puts = (id: number) => client.unsafe(`SELECT ${table}_puts($1::int) AS id`, [id]);
    await puts(500); line.cutAfter = 1;
    await expect(puts(501)).rejects.toMatchObject({ code: 'CONNECTION_CLOSED' });
    expect(await outcome(client, 'after')).toBe('right');
    expect(await beside.unsafe(`DELETE FROM ${table} WHERE id >= 500 RETURNING id`)).toHaveLength(2);
  } finally { await beside.unsafe(`DROP FUNCTION ${table}_puts(int)`); }
});
it('a refusal that only sounds like a stale statement is said, and not asked again', async () => {
  const client = opened(1), said = `SELECT $1::text AS who, pg_backend_pid() AS pid, ${table}_refuses() AS yes`;
  await beside.unsafe(`CREATE SEQUENCE ${table}_times`);
  await beside.unsafe(`CREATE FUNCTION ${table}_refuses() RETURNS boolean LANGUAGE plpgsql AS $$ BEGIN
    IF nextval('${table}_times') = 1 THEN RAISE EXCEPTION 'cached plan must not change result type' USING ERRCODE = '0A000'; END IF; RETURN true; END $$`);
  try {
    await client.unsafe('SELECT $1::int', [1]);
    /* Raised by a function it is somebody's own words, not a stale statement: it is said. */
    await expect(client.unsafe(said, ['me'])).rejects.toMatchObject({ code: '0A000' });
    expect((await client.unsafe(said, ['me']))[0]).toMatchObject({ who: 'me', yes: true });
  } finally { await beside.unsafe(`DROP FUNCTION ${table}_refuses()`); await beside.unsafe(`DROP SEQUENCE ${table}_times`); }
});
/* `db.ts` sets no idle timer: over a dead path it would leave the next question waiting for good. On a path that is well, a line closed so still answers each its own. */
it.each([1, 3])('a line closed for being idle, just as the next page asks: every answer is its own (%i at once)', async max => {
  const client = preparedPostgresClient(answersToTheirAskers(one => postgres(url, { prepare: true, ssl: false, onnotice: () => undefined, idle_timeout: 0.05, ...one }), { max, silentMs: SILENT }, promptly(url)));
  close.push(() => client.end({ timeout: 0 }));
  const seen = new Set<string>(), backends = new Set<number>();
  for (let turn = 0; turn < 60; turn += 1) {
    seen.add(await outcome(client, `idle ${turn}`));
    backends.add((await client.unsafe('SELECT pg_backend_pid() AS pid'))[0]!.pid as number);
    await new Promise(done => setTimeout(done, 40 + turn % 20));
  }
  expect([...seen]).toEqual(['right']); expect(backends.size, 'none was closed').toBeGreaterThan(1);
});
/* What `postgres-answers.ts` knows of the driver was read in this version. Another one: read it again, then change this. */
it('the driver is the one this was written against', async () => {
  const { readFile } = await import('node:fs/promises'), { fileURLToPath } = await import('node:url');
  const found = JSON.parse(await readFile(fileURLToPath(new URL('../../node_modules/postgres/package.json', import.meta.url)), 'utf8')) as { version: string };
  expect(found.version).toBe('3.4.9');
});
