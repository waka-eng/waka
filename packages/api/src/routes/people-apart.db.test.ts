/** NEVER PUT TWO PEOPLE TOGETHER WHO ARE APART, IN ANY PART OF WAKA (goal
 * `people-you-share-it-with`, rule 4): one blocked the other, or one was stopped.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The program, what each saved in it, the
 * rounds and the pods are the real ones on real SQL. */
import { afterAll, beforeEach, describe, expect, it } from "vitest";

import { createTestDatabase, type TestDatabase } from "../../test/helpers/index.js";
import { peopleOf, type Person } from "../../test/helpers/people.js";
import { readMyMeetings, suggestMeetings } from "../lib/meetings.js";
import { decidePodProposal, listPodProposals, proposePods } from "../lib/pods.js";
import { readWhoElse } from "../lib/who-else.js";

let t: TestDatabase;
beforeEach(async () => { t ??= await createTestDatabase(); await t.truncateAll(); });
afterAll(async () => { await t?.cleanup(); });
const { person, cohort } = peopleOf(() => t);

const put = async (group: string, p: Person, text: string) => {
  const id = (await t.sql`INSERT INTO inspirations(profile_id,text) VALUES (${p.profileId},${text}) RETURNING id`)[0]!.id as string;
  await t.sql`INSERT INTO group_inspirations(group_id,inspiration_id,profile_id) VALUES (${group},${id},${p.profileId})`;
  return id;
};
const block = (one: Person, other: Person) => t.sql`INSERT INTO people_blocks(blocker_id,blocked_id) VALUES (${one.profileId},${other.profileId})`;
const stop = (p: Person) => t.sql`INSERT INTO people_stopped(profile_id) VALUES (${p.profileId})`;
/** Two who share a rare word, and three more who share nothing with anybody. */
async function program() {
  const [a, b, ...rest] = [await person("Ara"), await person("Bom"), await person("Coral"), await person("Dan"), await person("Eun")] as [Person, Person, ...Person[]];
  const group = await cohort([a, b, ...rest]), mine = await put(group, a, "celadon kiln firing at midnight"); await put(group, b, "celadon kiln in winter");
  for (const [at, p] of rest.entries()) await put(group, p, ["bicycles along rivers", "violin strings tuning", "satellite antennas humming"][at]!);
  return { a, b, group, mine, all: [a, b, ...rest] };
}
const APART: Array<[string, (a: Person, b: Person) => Promise<unknown>]> = [["one blocked the other", (a, b) => block(a, b)], ["the other blocked them", (a, b) => block(b, a)], ["one was stopped", (a) => stop(a)], ["the other was stopped", (_a, b) => stop(b)]];

describe("the program's meeting round, and who else saved this", () => {
  it("puts these two together when nothing is between them", async () => {
    const p = await program(); await suggestMeetings(t.db as never, p.group);
    expect((await readMyMeetings(t.db as never, p.group, p.a.profileId)).map((one) => one.with.name)).toEqual(["Bom"]);
    expect((await readWhoElse(t.db as never, { inspirationId: p.mine, profileId: p.a.profileId })).map((one) => one.name)).toEqual(["Bom"]);
  });
  it.each(APART)("never when %s", async (_why, act) => {
    const p = await program(); await act(p.a, p.b); await suggestMeetings(t.db as never, p.group);
    expect(await t.sql`SELECT 1 FROM cohort_meetings`).toHaveLength(0);
    expect(await readWhoElse(t.db as never, { inspirationId: p.mine, profileId: p.a.profileId })).toEqual([]);
  });
  it.each(APART)("a meeting suggested before is not there any more once %s", async (_why, act) => {
    const p = await program(); await suggestMeetings(t.db as never, p.group); await act(p.a, p.b);
    for (const one of [p.a, p.b]) expect(await readMyMeetings(t.db as never, p.group, one.profileId)).toEqual([]);
  });
});

describe("pods", () => {
  async function five() { const p = await program(); for (const one of p.all) await t.sql`INSERT INTO pod_opt_ins(group_id,profile_id) VALUES (${p.group},${one.profileId})`; return p; }
  const proposed = async (group: string) => (await t.sql`SELECT m.proposal_id AS pod, m.profile_id AS who FROM pod_proposal_members m JOIN pod_proposals p ON p.id = m.proposal_id WHERE p.group_id = ${group}`).map((row) => row.who as string);
  it.each(APART)("two are never in one when %s, and everybody else still is", async (_why, act) => {
    const p = await five(); await act(p.a, p.b); await proposePods(t.db as never, p.group);
    const inOne = await proposed(p.group); expect(inOne).toHaveLength(4); expect([p.a, p.b].filter((one) => inOne.includes(one.profileId))).toHaveLength(1);
  });
  it("one waiting for the organizer cannot be approved with two in it who are apart since, and the reason is the one said for anybody", async () => {
    const p = await five(); await proposePods(t.db as never, p.group); await block(p.b, p.a);
    const { proposals } = await listPodProposals(t.db as never, p.group);
    expect(await decidePodProposal(t.db as never, { groupId: p.group, proposalId: proposals[0]!.id, decidedBy: p.all[4]!.profileId, approve: true })).toEqual({ ok: false, reason: "members" });
    expect(await decidePodProposal(t.db as never, { groupId: p.group, proposalId: proposals[0]!.id, decidedBy: p.all[4]!.profileId, approve: true, members: p.all.slice(1).map((one) => one.profileId) })).toMatchObject({ ok: true });
  });
});
