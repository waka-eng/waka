/**
 * THE ORGANIZER'S TEAMS, BUSES AND TOURS, CHANGED ONE AT A TIME (Phase 9). The
 * door replaces the whole list, so the list is read again before each change,
 * as `change-schedule.ts` does for a talk: what was added on another device
 * stays.
 */
import { readGroupingTotals, replaceGroupings, type ApiGroupingKind, type ApiGroupingTotal } from "./api/cohorts";
import { ApiError } from "./api/http";

const GROUPINGS_MAX = 100;
export const GROUPING_LABEL_MAX = 60;
type Refusal = "one-column" | "too-long" | "too-many" | "taken" | "gone" | "held";
export type GroupingsChanged = { ok: true; groupings: ApiGroupingTotal[] } | { ok: false; reason: Refusal };

/** A pasted column: one name a row, a repeated one once. A block of several
    columns is not taken: the one beside the names is most often the students. */
export function namesIn(pasted: string): string[] | "one-column" {
  const rows = pasted.split(/\r\n|\r|\n/).map((row) => row.split("\t").map((cell) => cell.trim().replace(/\s+/g, " ")).filter(Boolean)).filter((cells) => cells.length);
  if (rows.length > 1 && rows.some((cells) => cells.length > 1)) return "one-column";
  return [...new Set(rows.flat())];
}

const same = (one: { kind: ApiGroupingKind; label: string }) => ({ kind: one.kind, label: one.label, ...("id" in one ? { id: (one as ApiGroupingTotal).id } : {}) });

export async function addGroupings(groupId: string, kind: ApiGroupingKind, pasted: string): Promise<GroupingsChanged> {
  const names = namesIn(pasted);
  if (names === "one-column") return { ok: false, reason: names };
  if (names.some((name) => name.length > GROUPING_LABEL_MAX)) return { ok: false, reason: "too-long" };
  const now = await readGroupingTotals(groupId);
  const fresh = names.filter((name) => !now.some((one) => one.kind === kind && one.label === name));
  if (!fresh.length) return { ok: true, groupings: now };
  if (now.length + fresh.length > GROUPINGS_MAX) return { ok: false, reason: "too-many" };
  return { ok: true, groupings: await replaceGroupings(groupId, [...now.map(same), ...fresh.map((label) => ({ kind, label }))]) };
}

export async function renameGrouping(groupId: string, id: string, asked: string): Promise<GroupingsChanged> {
  const label = asked.trim().replace(/\s+/g, " "), now = await readGroupingTotals(groupId), one = now.find((row) => row.id === id);
  if (!one) return { ok: false, reason: "gone" };
  if (now.some((row) => row.id !== id && row.kind === one.kind && row.label === label)) return { ok: false, reason: "taken" };
  return { ok: true, groupings: await replaceGroupings(groupId, now.map((row) => same(row.id === id ? { ...row, label } : row))) };
}

export async function removeGrouping(groupId: string, id: string): Promise<GroupingsChanged> {
  const now = await readGroupingTotals(groupId);
  if (!now.some((row) => row.id === id)) return { ok: false, reason: "gone" };
  try {
    return { ok: true, groupings: await replaceGroupings(groupId, now.filter((row) => row.id !== id).map(same)) };
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) return { ok: false, reason: "held" };
    throw error;
  }
}
