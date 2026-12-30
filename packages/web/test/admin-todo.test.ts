/** WHAT THIS MOCKS, AND WHY (gate G6): nothing. `adminTodos` is a pure function of what the server said and the time. */
import { describe, expect, it } from "vitest";

import { adminTodos } from "../src/lib/admin-todo";
import type { ApiAdminCohort } from "../src/lib/api/lists";

const NOW = Date.parse("2027-01-27T09:00:00Z");
const ago = (days: number) => new Date(NOW - days * 86_400_000).toISOString();
const talk = (id: string, endedDaysAgo: number, shared: boolean) =>
  ({ id, title: `Talk ${id}`, speaker: null, startsAt: ago(endedDaysAgo + 0.05), endsAt: ago(endedDaysAgo), shared });
const program = (over: Partial<ApiAdminCohort>): ApiAdminCohort => ({
  id: "p", name: "SNU", timezone: "Asia/Seoul", joinCode: "X", people: 10, seated: true, runs: true,
  createdAt: ago(5), drafts: 0, talks: [talk("later", -3, false)], ...over,
});

describe("adminTodos", () => {
  it("asks for nothing from a program that is on its way", () => {
    expect(adminTodos([program({})], { waiting: false, late: false }, NOW)).toEqual([]);
  });

  it("asks for a list from talks that ended without one, latest first, and lets old ones go", () => {
    const todo = adminTodos([program({ talks: [talk("old", 9, false), talk("a", 2, false), talk("b", 1, false), talk("done", 0.5, true)] })], null, NOW);
    expect(todo).toEqual([{ kind: "talks", program: "SNU", talk: "Talk b", count: 2, to: "/admin/send?program=p&talk=b" }]);
  });

  it("puts reports first, then talks, drafts, and what is not set up", () => {
    const todo = adminTodos([
      program({ id: "new", name: "New", people: 0, talks: [] }),
      program({ drafts: 2, talks: [talk("a", 1, false)] }),
    ], { waiting: true, late: true }, NOW);
    expect(todo.map((row) => row.kind)).toEqual(["reports", "talks", "drafts", "noTalks", "nobody"]);
    expect(todo[0]).toMatchObject({ late: true });
  });

  it("asks only somebody who runs a program to add its talks", () => {
    expect(adminTodos([program({ talks: [], runs: false })], null, NOW)).toEqual([]);
  });

  it("asks nothing of a program that is over, or one that never began and is old", () => {
    expect(adminTodos([program({ people: 0, drafts: 1, talks: [talk("a", 20, false)] })], null, NOW)).toEqual([]);
    expect(adminTodos([program({ people: 0, talks: [], createdAt: ago(90) })], null, NOW)).toEqual([]);
  });

  it("says nothing about talks when the server did not say whether a list was shared", () => {
    const { shared: _shared, ...unsaid } = talk("a", 1, false);
    expect(adminTodos([program({ talks: [unsaid] })], null, NOW)).toEqual([]);
  });
});
