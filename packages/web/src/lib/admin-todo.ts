/**
 * WHAT NEEDS DOING, for the top of `/admin`: reports nobody has read, talks
 * that ended with no list shared, drafts left unshared, and a program with no
 * talks or nobody in it. Each is one row with one place to do it.
 */
import type { ApiAdminCohort } from "./api/lists";

const DAY = 86_400_000;
/** A talk older than this is let go: its list is not coming. */
const TALK_DAYS = 7;
/** A program that ended this long ago asks for nothing more. */
const OVER_DAYS = 14;
/** And one made this long ago that never began. */
const NEVER_BEGAN_DAYS = 60;

export type AdminTodo =
  | { kind: "reports"; late: boolean; to: string }
  | { kind: "talks"; program: string; talk: string; count: number; to: string }
  | { kind: "drafts"; program: string; count: number; to: string }
  | { kind: "noTalks" | "nobody"; program: string; to: string };

export function adminTodos(
  cohorts: readonly ApiAdminCohort[],
  reports: { waiting: boolean; late: boolean } | null,
  now: number,
): AdminTodo[] {
  const talks: AdminTodo[] = [], drafts: AdminTodo[] = [], setUp: AdminTodo[] = [];
  for (const cohort of cohorts) {
    const ends = cohort.talks.map((talk) => Date.parse(talk.endsAt));
    if (ends.length > 0 && Math.max(...ends) < now - OVER_DAYS * DAY) continue;
    const page = `/admin/c/${cohort.id}`;
    const over = cohort.talks
      .filter((talk) => talk.shared === false && Date.parse(talk.endsAt) <= now && Date.parse(talk.endsAt) > now - TALK_DAYS * DAY)
      .sort((a, b) => Date.parse(b.endsAt) - Date.parse(a.endsAt));
    if (over[0]) {
      talks.push({ kind: "talks", program: cohort.name, talk: over[0].title, count: over.length, to: `/admin/send?program=${cohort.id}&talk=${over[0].id}` });
    }
    if (cohort.drafts) drafts.push({ kind: "drafts", program: cohort.name, count: cohort.drafts, to: page });
    const young = !cohort.createdAt || Date.parse(cohort.createdAt) > now - NEVER_BEGAN_DAYS * DAY;
    if (cohort.runs && young && cohort.talks.length === 0) setUp.push({ kind: "noTalks", program: cohort.name, to: `${page}/talks/new?paste` });
    if (young && cohort.people === 0) setUp.push({ kind: "nobody", program: cohort.name, to: page });
  }
  return [
    ...(reports?.waiting ? [{ kind: "reports" as const, late: reports.late, to: "/admin/reports" }] : []),
    ...talks, ...drafts, ...setUp,
  ];
}
