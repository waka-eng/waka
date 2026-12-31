import { afterAll, beforeAll, expect, it } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { readBroadcastFeedForProfile, readProgramLinesForProfile } from './broadcast-lists.js';
let t: TestDatabase; beforeAll(async () => { t = await createTestDatabase(); }); afterAll(async () => { await t?.cleanup(); });
it('every session of a long program stays', async () => {
  const person = async (n: string) => { const [a] = await t.sql`INSERT INTO accounts (email) VALUES (${`${n}@example.test`}) RETURNING id`; const [p] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${a!.id}, 'human', ${n}) RETURNING id`; return p!.id as string; };
  const org = await person('org'), me = await person('me');
  const [g] = await t.sql`INSERT INTO groups (name, join_code, kind) VALUES ('Harbour', 'JOINX1', 'cohort') RETURNING id`;
  await t.sql`INSERT INTO group_members (group_id, profile_id) VALUES (${g!.id}, ${me})`;
  for (let s = 0; s < 45; s += 1) {
    const [l] = await t.sql`INSERT INTO broadcast_lists (group_id, created_by_profile_id, audience, title, status, published_at) VALUES (${g!.id}, ${org}, 'cohort', ${`Session ${s}`}, 'published', now() - make_interval(hours => ${45 - s})) RETURNING id`;
    await t.sql`INSERT INTO broadcast_items (list_id, position, body) SELECT ${l!.id}, n, ${`s${s} line `} || n FROM generate_series(0, 9) n`;
  }
  const feed = await readBroadcastFeedForProfile(t.db as never, { profileId: me, cohortsOn: true });
  const lines = await readProgramLinesForProfile(t.db as never, { profileId: me, cohortsOn: true });
  expect({ feed: feed.shared.length, lines: lines.length }).toEqual({ feed: 450, lines: 450 });
});
