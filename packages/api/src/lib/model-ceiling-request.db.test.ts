/**
 * PAST THE CEILING A SIGNED-IN REQUEST'S MODEL CALL IS REFUSED, UNSENT.
 *
 * The ceilings on record are US$1 an account and US$35 a cohort, a month.
 * Queued work waits at them (`cohort-spend.db.test.ts`). A model call made
 * while answering a request cannot wait, so this holds the other half: under
 * the ceiling the call goes out and its price lands on the cohort's ledger;
 * at the account's ceiling, or the cohort's, the call is refused before
 * anything is sent, nothing is charged for it, and nobody is told a provider
 * failed. Someone outside the cohort, and everyone while the flag is off,
 * is not touched.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `./db.js` binds the session lookup and
 * the ledger to a disposable Postgres. The provider is a recorded `fetch`
 * handed to the real client (`callOpenRouter`), which answers with a price,
 * so no provider is called and "not sent" can be counted. `process.stdout`
 * is watched to read the alerts. The session, `requireAuth`, the client, the
 * one road to every provider (`fetchModelWithTimeout`), the meter and the
 * ceilings are real.
 */
import { Hono } from 'hono';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
const state = vi.hoisted(() => ({ db: null as unknown }));
vi.mock('./db.js', () => ({ getDb: () => state.db }));
import { signSessionToken } from './auth.js';
import { spendMonth } from './cohort-spend.js';
import { requireAuth, type AuthEnv } from './middleware.js';
import { ACCOUNT_MONTHLY_MODEL_CEILING_USD, COHORT_MODEL_CEILING_USD } from './model-budget.js';
import { ModelCeilingReached } from './model-spend-meter.js';
import { callOpenRouter } from './openrouter-http.js';
import { createSessionRow } from './session.js';

let t: TestDatabase;
let lines: string[] = [];
beforeAll(async () => { t = await createTestDatabase(); state.db = t.db; });
beforeEach(async () => {
  await t.truncateAll();
  vi.stubEnv('WAKA_COHORTS', '1');
  vi.stubEnv('WAKA_STAGE', 'production');
  lines = [];
  vi.spyOn(process.stdout, 'write').mockImplementation((line) => { lines.push(String(line)); return true; });
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });
afterAll(async () => { await t?.cleanup(); });

const micros = (usd: number) => Math.round(usd * 1_000_000);
const alerts = () => lines.flatMap((line) => { try { const said = JSON.parse(line); return said.event === 'operational_fault' ? [said.code] : []; } catch { return []; } });

it('the ceilings are the numbers on record', () => {
  expect(COHORT_MODEL_CEILING_USD).toEqual({ account: 1, cohort: 35 });
});

let seq = 0;
async function person(name: string) {
  seq += 1;
  const email = `ceiling-${seq}@example.test`;
  const [account] = await t.sql`INSERT INTO accounts (email) VALUES (${email}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, 'human', ${name}) RETURNING id`;
  const token = await signSessionToken({ profileId: profile!.id as string, email });
  await createSessionRow({ profileId: profile!.id as string, token });
  return { accountId: account!.id as string, profileId: profile!.id as string, token };
}
type Person = Awaited<ReturnType<typeof person>>;
async function cohort(...members: Person[]) {
  const [group] = await t.sql`INSERT INTO groups (name, kind, join_code) VALUES ('2027 서울 기수', 'cohort', ${`ceiling-${seq}`}) RETURNING id`;
  for (const member of members) await t.sql`INSERT INTO group_members (group_id, profile_id) VALUES (${group!.id}, ${member.profileId})`;
  return group!.id as string;
}
const spend = (groupId: string, accountId: string, usd: number) =>
  t.sql`INSERT INTO cohort_model_spend (group_id, account_id, month, micros) VALUES (${groupId}, ${accountId}, ${spendMonth(new Date())}, ${micros(usd)})`;
const ledger = async (accountId: string) => Number((await t.sql`SELECT coalesce(sum(micros), 0) AS micros FROM cohort_model_spend WHERE account_id = ${accountId}`)[0]!.micros);

/** A signed-in route that asks a model twice, as a search by meaning would, and says what happened. */
function door(priceUsd: number) {
  const provider = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: '{}' }, finish_reason: 'stop' }], usage: { cost: priceUsd } }), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  const ask = () => callOpenRouter({ model: 'synthetic/none', messages: [{ role: 'user', content: '무엇이 비슷한가 what is alike' }] } as never, 'embedding',
    { apiKey: 'synthetic-not-a-key', fetchFn: provider as unknown as typeof fetch });
  const app = new Hono<AuthEnv>().get('/ask', requireAuth, async (c) => {
    const outcomes: string[] = [];
    for (let i = 0; i < 2; i += 1) {
      try { await ask(); outcomes.push('answered'); }
      catch (error) { outcomes.push(error instanceof ModelCeilingReached ? 'refused' : `failed: ${String(error)}`); }
    }
    return c.json({ outcomes });
  });
  const asks = async (who: Person) => {
    const response = await app.request('/ask', { headers: { Authorization: `Bearer ${who.token}` } });
    expect(response.status).toBe(200);
    return (await response.json() as { outcomes: string[] }).outcomes;
  };
  return { provider, asks };
}

it('under the ceiling the model is asked, and what it cost is on the cohort\'s ledger', async () => {
  const jimin = await person('지민');
  await cohort(jimin);
  const { provider, asks } = door(0.002);
  expect(await asks(jimin)).toEqual(['answered', 'answered']);
  expect(provider).toHaveBeenCalledTimes(2);
  expect(await ledger(jimin.accountId)).toBe(micros(0.004));
});

it('at the account\'s ceiling the call is refused without calling the model, and a classmate\'s still goes', async () => {
  const jimin = await person('지민'), ben = await person('Ben');
  const group = await cohort(jimin, ben);
  await spend(group, jimin.accountId, COHORT_MODEL_CEILING_USD.account);
  const { provider, asks } = door(0.002);

  expect(await asks(jimin)).toEqual(['refused', 'refused']);
  expect(provider, 'a request left for the provider past the ceiling').not.toHaveBeenCalled();
  expect(await ledger(jimin.accountId), 'a refused call was charged').toBe(micros(COHORT_MODEL_CEILING_USD.account));
  expect(alerts(), 'a refusal is not a provider failure').not.toContain('provider_failure');

  expect(await asks(ben)).toEqual(['answered', 'answered']);
  expect(provider).toHaveBeenCalledTimes(2);
});

it('one cent under is asked; the request that crosses is the last one answered', async () => {
  const jimin = await person('지민');
  const group = await cohort(jimin);
  await spend(group, jimin.accountId, COHORT_MODEL_CEILING_USD.account - 0.01);
  const { provider, asks } = door(0.02);
  /* The ceiling is read once a request: this one crosses it and finishes. */
  expect(await asks(jimin)).toEqual(['answered', 'answered']);
  expect(await ledger(jimin.accountId)).toBeGreaterThanOrEqual(micros(COHORT_MODEL_CEILING_USD.account));
  provider.mockClear();
  expect(await asks(jimin)).toEqual(['refused', 'refused']);
  expect(provider).not.toHaveBeenCalled();
});

it('at the cohort\'s ceiling every member is refused, and someone outside it is not', async () => {
  const jimin = await person('지민'), ben = await person('Ben'), outside = await person('Outside');
  const group = await cohort(jimin, ben);
  await spend(group, jimin.accountId, COHORT_MODEL_CEILING_USD.cohort);
  const { provider, asks } = door(0.002);
  expect(await asks(ben)).toEqual(['refused', 'refused']);
  expect(await asks(jimin)).toEqual(['refused', 'refused']);
  expect(provider).not.toHaveBeenCalled();
  expect(await asks(outside)).toEqual(['answered', 'answered']);
  expect(provider).toHaveBeenCalledTimes(2);
  expect(await ledger(outside.accountId), 'someone in no cohort has no ledger').toBe(0);
});

it('last month\'s spend does not refuse this month', async () => {
  const jimin = await person('지민');
  const group = await cohort(jimin);
  const last = new Date(); last.setUTCDate(1); last.setUTCMonth(last.getUTCMonth() - 1);
  await t.sql`INSERT INTO cohort_model_spend (group_id, account_id, month, micros) VALUES (${group}, ${jimin.accountId}, ${spendMonth(last)}, ${micros(COHORT_MODEL_CEILING_USD.cohort)})`;
  const { provider, asks } = door(0.002);
  expect(await asks(jimin)).toEqual(['answered', 'answered']);
  expect(provider).toHaveBeenCalledTimes(2);
});

it('with the cohort flag off nothing is refused and nothing is written', async () => {
  const jimin = await person('지민');
  const group = await cohort(jimin);
  await spend(group, jimin.accountId, COHORT_MODEL_CEILING_USD.cohort);
  vi.stubEnv('WAKA_COHORTS', '0');
  const { provider, asks } = door(0.002);
  expect(await asks(jimin)).toEqual(['answered', 'answered']);
  expect(provider).toHaveBeenCalledTimes(2);
  expect(await ledger(jimin.accountId)).toBe(micros(COHORT_MODEL_CEILING_USD.cohort));
});

it('tracks and enforces the universal $10/month ceiling even outside cohorts and with WAKA_COHORTS=0', async () => {
  vi.stubEnv('WAKA_COHORTS', '0');
  const solo = await person('Solo');
  const { provider, asks } = door(0.003);

  expect(await asks(solo)).toEqual(['answered', 'answered']);
  expect(provider).toHaveBeenCalledTimes(2);
  const [afterFirst] = await t.sql`SELECT micros FROM account_model_spend WHERE account_id = ${solo.accountId} AND month = ${spendMonth(new Date())}`;
  expect(Number(afterFirst?.micros ?? 0)).toBe(micros(0.006));

  await t.sql`UPDATE account_model_spend SET micros = ${micros(ACCOUNT_MONTHLY_MODEL_CEILING_USD)} WHERE account_id = ${solo.accountId} AND month = ${spendMonth(new Date())}`;
  provider.mockClear();
  expect(await asks(solo)).toEqual(['refused', 'refused']);
  expect(provider).not.toHaveBeenCalled();
});
