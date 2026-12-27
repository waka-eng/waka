#!/usr/bin/env tsx
/**
 * A PRINCIPLE THAT FINDS PEOPLE, END TO END (goal `principles-find-people`,
 * phase 7).
 *
 * Four students and an organizer in one cohort, through the real API over
 * HTTP. Jimin and Ben hold the same choice in different words, Chloe holds
 * the opposite choice in the same words, Doyun shares nothing. Each holds a
 * private principle too, and a save and a signal behind every principle,
 * all marked so a leak is found by its text. Then, measured on what the
 * server returns:
 *
 *   1. SHARE      a yes for one exact sentence puts it in the cohort; a
 *                 one-sided share is shown to nobody
 *   2. SEE        once two have shared, each is shown the other's sentence,
 *                 what it wins over, a name and a hue, in exactly those
 *                 fields; each is named under the other's principle; the
 *                 one who chose the opposite is named under neither
 *   3. NOTHING BEHIND IT   no private principle, save, signal or exception
 *                 (`unless_when`, set on every shared one here) of anyone is
 *                 in any answer of any cohort door, to anyone; somebody who
 *                 shared nothing, and the organizer, are shown no principle
 *   4. UN-SHARE   one press, and the next read does not have it
 *   5. REWRITE    changing the sentence takes it out; the old yes is refused
 *   6. ERASURE    deleting the account removes it from every read and table
 *   7. FLAGS OFF  the same database behind an API with either flag unset
 *                 answers 404 at every principle door
 *   8. SHARPNESS  the fixture's forty lines: every generic one is flagged
 *                 "fits anyone", every trade-off passes the gate
 *
 * NOT SHOWN, SAID PLAINLY. The goal's gate for this phase also asked that
 * the two be suggested to each other for a meeting and sit in one pod. No
 * matching reads a principle: the affinity term failed its gate in phase 6
 * and was reverted. So this proves they are NAMED under each other's
 * principle, and does not prove a meeting or a pod.
 *
 * FREE. It starts its own API processes on its own database (made here,
 * dropped at the end), with the two flags on in the first process only. The
 * queue's drain is off and no key is in the environment: no model is
 * reached and nothing is spent. It refuses any server not on this machine.
 *
 *     DB_CONNECTION_URL=<a local Postgres> pnpm e2e:principles-resonance
 */
import assert from "node:assert/strict";
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const ORGANIZER = "principles-organizer@e2e.waka.test";
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
const step = (name: string) => console.log(`  · ${name}`);

interface Person { name: string; email: string; accountId: string; profileId: string; token: string }
interface Answer { status: number; text: string; json: any }

async function main() {
  const given = new URL(process.env.DB_CONNECTION_URL ?? "");
  assert.ok(["127.0.0.1", "localhost"].includes(given.hostname), "this makes and drops a database: only on a local server");
  const database = `waka_resonance_${randomBytes(4).toString("hex")}`;
  const admin = postgres(given.href, { max: 1, onnotice: () => {} });
  await admin.unsafe(`CREATE DATABASE "${database}"`);
  const url = new URL(given.href);
  url.pathname = `/${database}`;
  const secret = randomBytes(32).toString("hex");
  const firstPort = 4100 + Math.floor(Math.random() * 400);
  const env = (port: number, flags: Record<string, string>): NodeJS.ProcessEnv => ({
    PATH: process.env.PATH, HOME: process.env.HOME, DB_CONNECTION_URL: url.href, JWT_SECRET: secret, PORT: String(port), WAKA_STAGE: "test",
    WAKA_BACKGROUND_JOB_AUTODRAIN: "0", WAKA_API_DOTENV_PATH: "/dev/null", WAKA_COHORT_ORGANIZERS: ORGANIZER, ...flags,
  });
  const migrated = spawnSync("pnpm", ["-s", "db:migrate"], { cwd: root, env: env(firstPort, {}), encoding: "utf8" });
  assert.equal(migrated.status, 0, `migrations failed: ${migrated.stdout.slice(-600)}${migrated.stderr.slice(-600)}`);
  const sql = postgres(url.href, { max: 4, onnotice: () => {} });
  const running: ChildProcess[] = [];
  const start = async (port: number, flags: Record<string, string>): Promise<string> => {
    let said = "";
    const api = spawn(resolve(root, "node_modules/.bin/tsx"), ["src/server.ts"], { cwd: resolve(root, "packages/api"), env: env(port, flags) });
    running.push(api);
    api.stdout!.on("data", (chunk) => { said += chunk; });
    api.stderr!.on("data", (chunk) => { said += chunk; });
    const base = `http://127.0.0.1:${port}`;
    for (let tries = 0; ; tries += 1) {
      if (await fetch(`${base}/api/health`).then((r) => r.ok, () => false)) return base;
      assert.ok(tries < 160 && api.exitCode === null, `the API did not start: ${said.slice(-800)}`);
      await wait(250);
    }
  };
  try {
    /* the flags are on in this one process, and nowhere else */
    const on = await start(firstPort, { WAKA_COHORTS: "1", WAKA_SHARED_PRINCIPLES: "1" });
    process.env.JWT_SECRET = secret;
    const { signSessionToken } = await import("../../packages/api/src/lib/auth.js");
    const { hashSessionToken } = await import("../../packages/api/src/lib/session.js");
    const { COHORT_NOTICE_VERSION } = await import("../../packages/api/src/lib/cohort-notice.js");
    const { PRINCIPLE_SHARE_CONSENT_VERSION } = await import("../../packages/api/src/lib/cohort-principles.js");

    const person = async (name: string, email = `resonance-${randomBytes(4).toString("hex")}@e2e.waka.test`): Promise<Person> => {
      const [account] = await sql`INSERT INTO accounts (email, email_verified_at) VALUES (${email}, now()) RETURNING id`;
      const [profile] = await sql`INSERT INTO profiles (account_id, type, name, preferred_locale) VALUES (${account!.id}, 'human', ${name}, 'ko-KR') RETURNING id`;
      const token = await signSessionToken({ profileId: profile!.id as string, email });
      await sql`INSERT INTO sessions (profile_id, token_hash, expires_at) VALUES (${profile!.id}, ${await hashSessionToken(token)}, now() + interval '1 hour')`;
      return { name, email, accountId: account!.id as string, profileId: profile!.id as string, token };
    };
    const call = async (base: string, who: Person, method: string, path: string, body?: unknown): Promise<Answer> => {
      const response = await fetch(`${base}${path}`, { method, headers: { authorization: `Bearer ${who.token}`, accept: "application/json",
        ...(body === undefined ? {} : { "content-type": "application/json" }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
      const text = await response.text();
      return { status: response.status, text, json: (() => { try { return JSON.parse(text); } catch { return null; } })() };
    };
    /** A held principle with a save, a signal and a citation behind it. */
    const hold = async (who: Person, tag: string, statement: string, over: string | null): Promise<{ id: string; revision: string }> => {
      const [save] = await sql`INSERT INTO inspirations (profile_id, text) VALUES (${who.profileId}, ${`EVIDENCE-${tag} 내가 저장한 것`}) RETURNING id`;
      const [signal] = await sql`INSERT INTO signals (profile_id, statement) VALUES (${who.profileId}, ${`SIGNAL-${tag} 반복되는 것`}) RETURNING id`;
      await sql`INSERT INTO signal_evidence (signal_id, inspiration_id, profile_id, owner_profile_id) VALUES (${signal!.id}, ${save!.id}, ${who.profileId}, ${who.profileId})`;
      const [row] = await sql`INSERT INTO principles (profile_id, statement, origin, chosen_over, unless_when, rank, held_since)
        VALUES (${who.profileId}, ${statement}, 'minted', ${over}, ${over ? `UNLESS-${tag} 급할 때만` : null}, (SELECT count(*)::int + 1 FROM principles WHERE profile_id = ${who.profileId}), now())
        RETURNING id, statement_revision::text AS revision`;
      await sql`INSERT INTO principle_signals (profile_id, principle_id, signal_id) VALUES (${who.profileId}, ${row!.id}, ${signal!.id})`;
      return { id: row!.id as string, revision: row!.revision as string };
    };

    const organizer = await person("Organizer 진행자", ORGANIZER);
    const made = await call(on, organizer, "POST", "/api/groups", { name: "Resonance 기수", timezone: "Asia/Seoul" });
    assert.equal(made.status, 201, `the cohort was not made: ${made.text.slice(0, 200)}`);
    const cohort = made.json.cohort as { id: string; joinCode: string };
    const jimin = await person("지민 Jimin"), ben = await person("Ben 벤"), chloe = await person("Chloe 클로이"), doyun = await person("도윤 Doyun");
    for (const student of [jimin, ben, chloe, doyun]) {
      const joined = await call(on, student, "POST", "/api/groups/join", { code: cohort.joinCode, noticeVersion: COHORT_NOTICE_VERSION });
      assert.equal(joined.status, 200, `${student.name} did not join: ${joined.text.slice(0, 200)}`);
    }
    const g = `/api/groups/${cohort.id}`;
    const SENTENCE = "작은 도구를 골라요, small tools over big platforms";
    const OVER = "big platforms";
    const a = await hold(jimin, "A", SENTENCE, OVER);
    const b = await hold(ben, "B", "I pick small tools before big platforms, 매번", OVER);
    const c = await hold(chloe, "C", "Big platforms over small tools, 큰 쪽", "small tools");
    for (const who of [jimin, ben, chloe, doyun]) await hold(who, `PRIVATE-${who.name.slice(0, 2)}`, `PRIVATE 혼자만 아는 문장 ${who.name}`, "PRIVATE over");
    const yes = (revision: string) => ({ statementRevision: revision, consentVersion: PRINCIPLE_SHARE_CONSENT_VERSION, locale: "ko-KR" });
    const read = (who: Person, base = on) => call(base, who, "GET", `${g}/principles`);
    const everyone = [jimin, ben, chloe, doyun, organizer];

    step("1. share: a yes for one exact sentence; a one-sided share is shown to nobody");
    assert.deepEqual((await read(jimin)).json, { mine: [], shared: [] });
    assert.equal((await call(on, jimin, "PUT", `${g}/principles/${a.id}`, { ...yes(a.revision), consentVersion: "another-wording" })).status, 400, "a yes to another wording was taken");
    assert.equal((await call(on, jimin, "PUT", `${g}/principles/${a.id}`, yes("99"))).status, 409, "a yes to another sentence was taken");
    assert.equal((await call(on, ben, "PUT", `${g}/principles/${a.id}`, yes(a.revision))).status, 404, "somebody shared a principle that is not theirs");
    assert.equal((await call(on, organizer, "PUT", `${g}/principles/${a.id}`, yes(a.revision))).status, 403);
    assert.equal((await call(on, jimin, "PUT", `${g}/principles/${a.id}`, yes(a.revision))).status, 200);
    assert.deepEqual((await read(jimin)).json, { mine: [{ principleId: a.id, sameWay: [] }], shared: [] });
    for (const who of [ben, chloe, doyun, organizer]) {
      const answer = await read(who);
      assert.deepEqual(answer.json, { mine: [], shared: [] }, `${who.name} was shown a one-sided share`);
    }

    step("2. see: the sentence, what it wins over, a name and a hue; named under each other's; the opposite choice under neither");
    assert.equal((await call(on, ben, "PUT", `${g}/principles/${b.id}`, yes(b.revision))).status, 200);
    assert.equal((await call(on, chloe, "PUT", `${g}/principles/${c.id}`, yes(c.revision))).status, 200);
    const jimins = (await read(jimin)).json, bens = (await read(ben)).json, chloes = (await read(chloe)).json;
    for (const row of [...jimins.shared, ...bens.shared, ...chloes.shared]) {
      assert.deepEqual(Object.keys(row).sort(), ["chosenOver", "hue", "name", "profileId", "statement"], "a shared principle crossed with another field");
    }
    assert.deepEqual(bens.shared.find((row: any) => row.profileId === jimin.profileId),
      { profileId: jimin.profileId, name: jimin.name, hue: bens.shared.find((row: any) => row.profileId === jimin.profileId).hue, statement: SENTENCE, chosenOver: OVER });
    const under = (answer: any) => answer.mine.flatMap((row: any) => { assert.deepEqual(Object.keys(row).sort(), ["principleId", "sameWay"]); return row.sameWay; });
    assert.deepEqual(under(jimins), [{ profileId: ben.profileId, name: ben.name, hue: under(jimins)[0]?.hue }], "Ben was not the one named under Jimin's principle");
    assert.deepEqual(under(bens).map((row: any) => row.profileId), [jimin.profileId], "Jimin was not the one named under Ben's principle");
    assert.deepEqual(under(chloes), [], "the opposite choice was named as the same way");
    assert.ok(Number.isInteger(under(jimins)[0].hue));

    step("3. nothing behind it: no private principle, save or signal in any answer of any cohort door, to anyone");
    const doors = ["/api/groups", `${g}/principles`, `${g}/field`, `${g}/moments`, `${g}/pod`, `${g}/meetings`, `${g}/week-reading`, `${g}/tonight`,
      `${g}/roster`, `${g}/outcomes`, `${g}/reading-totals`, `${g}/meeting-totals`, `${g}/pod-proposals`];
    let answered = 0;
    for (const who of everyone) {
      for (const door of doors) {
        const answer = await call(on, who, "GET", door);
        if (answer.status === 200) answered += 1;
        assert.doesNotMatch(answer.text, /PRIVATE|EVIDENCE-|SIGNAL-/, `${door} leaked to ${who.name}`);
        /* the exception of a shared principle is its owner's: neither its text nor a field for it, in any door, to anyone */
        assert.doesNotMatch(answer.text, /UNLESS-|급할 때만|unless/i, `${door} carried an exception to ${who.name}`);
        /* a shared sentence is in the principle door for those who shared one, and in no other door for anyone */
        const mayHold = door === `${g}/principles` && [jimin, ben, chloe].includes(who);
        if (!mayHold) assert.doesNotMatch(answer.text, /small tools|Big platforms|작은 도구/, `${door} showed a principle to ${who.name}`);
      }
    }
    assert.ok(answered >= 20, `too few doors answered to call this a sweep: ${answered}`);
    for (const who of [doyun, organizer]) assert.deepEqual((await read(who)).json, { mine: [], shared: [] }, `${who.name} shared nothing and was shown a principle`);
    /* other people's own principle lists are their own: Ben cannot read Jimin's */
    const others = await call(on, ben, "GET", `/api/principles?profile=${jimin.profileId}`);
    assert.doesNotMatch(others.text, /PRIVATE|작은 도구/, "one person's principle list answered another");

    step("4. un-share: one press, and the next read does not have it");
    assert.equal((await call(on, jimin, "DELETE", `${g}/principles/${a.id}`)).status, 200);
    assert.deepEqual((await read(jimin)).json, { mine: [], shared: [] });
    assert.doesNotMatch((await read(ben)).text, /작은 도구|지민/, "it was still shown after the press");
    assert.deepEqual(under((await read(ben)).json), []);

    step("5. rewrite: changing the sentence takes it out, and the old yes is refused");
    assert.equal((await call(on, jimin, "PUT", `${g}/principles/${a.id}`, yes(a.revision))).status, 200);
    assert.match((await read(ben)).text, /작은 도구/);
    const rewritten = await call(on, jimin, "PATCH", `/api/principles/${a.id}`, { statement: "REWRITTEN 작은 도구부터, small tools first", expectedStatementRevision: a.revision });
    assert.equal(rewritten.status, 200, `the rewrite: ${rewritten.text.slice(0, 200)}`);
    assert.deepEqual([...await sql`SELECT 1 FROM group_principles WHERE principle_id = ${a.id}`], [], "the placement outlived the sentence it was a yes to");
    assert.doesNotMatch((await read(ben)).text, /REWRITTEN|작은 도구|지민/, "a rewritten sentence was shown under the old yes");
    assert.equal((await call(on, jimin, "PUT", `${g}/principles/${a.id}`, yes(a.revision))).status, 409, "the old yes was taken for the new sentence");
    const [now] = await sql`SELECT statement_revision::text AS revision FROM principles WHERE id = ${a.id}`;
    assert.equal((await call(on, jimin, "PUT", `${g}/principles/${a.id}`, yes(now!.revision as string))).status, 200);
    assert.match((await read(ben)).text, /REWRITTEN/);

    step("7. flags off: the same database, an API with either flag unset, every principle door 404");
    for (const [n, flags] of [[1, {}], [2, { WAKA_COHORTS: "1" }], [3, { WAKA_SHARED_PRINCIPLES: "1" }]] as const) {
      const off = await start(firstPort + n, flags);
      for (const who of [jimin, ben, organizer]) {
        const seen = await read(who, off);
        assert.equal(seen.status, 404, `flags ${JSON.stringify(flags)}: the read answered ${seen.status}`);
        assert.doesNotMatch(seen.text, /REWRITTEN|small tools|지민|Ben/, "a 404 carried a principle");
      }
      assert.equal((await call(off, ben, "PUT", `${g}/principles/${b.id}`, yes(b.revision))).status, 404);
      assert.equal((await call(off, ben, "DELETE", `${g}/principles/${b.id}`)).status, 404);
    }
    /* and the flags-on process still answers: it was the flag, not the data */
    assert.equal((await read(ben)).status, 200);

    step("6. erasure: deleting the account removes it from every read and from the table");
    const erased = await call(on, jimin, "DELETE", "/api/auth/me", { confirmation: "DELETE" });
    assert.equal(erased.status, 200, `the erasure: ${erased.text.slice(0, 200)}`);
    assert.deepEqual([...await sql`SELECT 1 FROM group_principles WHERE profile_id = ${jimin.profileId}`], []);
    assert.deepEqual([...await sql`SELECT 1 FROM principles WHERE profile_id = ${jimin.profileId}`], []);
    for (const who of [ben, chloe]) assert.doesNotMatch((await read(who)).text, /REWRITTEN|작은 도구|지민/, "an erased person's principle was still shown");
    assert.deepEqual(under((await read(ben)).json), []);

    step("8. sharpness: every generic line of the fixture is flagged, every trade-off passes");
    const { principleVoiceIssue } = await import("../../packages/api/src/lib/principle-quality.js");
    const { principleSharpness } = await import("../../packages/api/src/lib/principle-sharpness.js");
    const { principleSharpnessFixtures } = await import("../../packages/api/test/fixtures/principle-sharpness.js");
    const generic = principleSharpnessFixtures.filter((row) => row.kind === "generic"), tradeoffs = principleSharpnessFixtures.filter((row) => row.kind === "tradeoff");
    assert.ok(generic.length >= 20 && tradeoffs.length >= 20);
    for (const row of generic) {
      assert.equal(principleSharpness({ statement: row.statement, locale: row.locale, sources: row.saves, contrast: { over: row.over } }), "fits_anyone", `not flagged: ${row.statement}`);
    }
    for (const row of tradeoffs) {
      assert.equal(principleVoiceIssue(row.statement, row.saves, row.locale, { over: row.over }), null, `a real trade-off was refused: ${row.statement}`);
      assert.equal(principleSharpness({ statement: row.statement, locale: row.locale, sources: row.saves, contrast: { over: row.over } }), "tradeoff", `not read as a trade-off: ${row.statement}`);
    }

    console.log(`\nprinciples-resonance: all eight held (${answered} door answers swept; ${generic.length} generic lines flagged, ${tradeoffs.length} trade-offs passed). No model call, nothing spent.`);
    console.log("not shown: a meeting or a pod from a shared principle (no matching reads one; phase 6's term was reverted).");
  } finally {
    for (const api of running) api.kill("SIGTERM");
    await sql.end({ timeout: 2 });
    await wait(400);
    await admin.unsafe(`DROP DATABASE IF EXISTS "${database}" WITH (FORCE)`);
    await admin.end({ timeout: 2 });
  }
}

main().then(() => process.exit(0), (error) => { console.error(error); process.exit(1); });
