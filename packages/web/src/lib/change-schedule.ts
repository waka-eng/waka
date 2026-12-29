/**
 * Single-talk schedule edits for the redesigned `/cohort-console`
 * (re-read -> change that one talk -> send).
 *
 * The schedule API (`PUT /api/groups/:id/moments`) replaces the whole list.
 * Reading the current schedule first before saving or removing one talk keeps
 * any talk added on another device intact, and surfaces a clear "removed on
 * another device" outcome instead of silently resurrecting it.
 */
import { listCohortMoments, replaceCohortMoments, type ApiCohortMoment } from "./api/cohorts";
import { ApiError } from "./api/http";

export interface OneTalkChange {
  id?: string;
  title: string;
  speaker: string | null;
  startsAt: string;
  endsAt: string;
  /** whose it is; null is everybody's, left out is as it was */
  groupingId?: string | null;
}

export type SaveOneTalkResult =
  | { ok: true; moments: ApiCohortMoment[] }
  | { ok: false; reason: "gone" };

export type RemoveOneTalkResult =
  | { ok: true; moments: ApiCohortMoment[] }
  | { ok: false; reason: "gone" | "held" };

const toInput = (moment: ApiCohortMoment) => ({
  id: moment.id,
  title: moment.title,
  speaker: moment.speaker,
  startsAt: moment.startsAt,
  endsAt: moment.endsAt,
});

export async function saveOneTalk(groupId: string, change: OneTalkChange): Promise<SaveOneTalkResult> {
  const current = (await listCohortMoments(groupId)).filter((moment) => !moment.removed);
  if (change.id && !current.some((moment) => moment.id === change.id)) {
    return { ok: false, reason: "gone" };
  }
  const next = change.id
    ? current.map((moment) => (moment.id === change.id ? change : toInput(moment)))
    : [...current.map(toInput), change];
  const moments = await replaceCohortMoments(groupId, next);
  return { ok: true, moments };
}

export async function removeOneTalk(groupId: string, momentId: string): Promise<RemoveOneTalkResult> {
  const current = (await listCohortMoments(groupId)).filter((moment) => !moment.removed);
  if (!current.some((moment) => moment.id === momentId)) {
    return { ok: false, reason: "gone" };
  }
  const next = current.filter((moment) => moment.id !== momentId).map(toInput);
  try {
    const moments = await replaceCohortMoments(groupId, next);
    return { ok: true, moments };
  } catch (error) {
    if (error instanceof ApiError && error.status === 409) {
      return { ok: false, reason: "held" };
    }
    throw error;
  }
}
