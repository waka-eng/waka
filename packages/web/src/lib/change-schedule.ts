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

/** As many as the server keeps for one program (`momentsSchema`). */
export const SCHEDULE_MAX = 200;
export type NewTalk = Pick<OneTalkChange, "title" | "speaker" | "startsAt" | "endsAt">;
export const sameTalk = (a: Pick<NewTalk, "title" | "startsAt">, b: Pick<NewTalk, "title" | "startsAt">): boolean =>
  a.title.trim() === b.title.trim() && Date.parse(a.startsAt) === Date.parse(b.startsAt);

/** Put several on the schedule in one go. One already there is left as it is, so pressing again after a lost answer adds nothing twice. */
export async function addTalks(groupId: string, talks: readonly NewTalk[]): Promise<{ ok: true; moments: ApiCohortMoment[] } | { ok: false; reason: "full" }> {
  const current = (await listCohortMoments(groupId)).filter((moment) => !moment.removed);
  const fresh = talks.filter((talk) => !current.some((one) => sameTalk(one, talk)));
  if (fresh.length === 0) return { ok: true, moments: current };
  if (current.length + fresh.length > SCHEDULE_MAX) return { ok: false, reason: "full" };
  return { ok: true, moments: await replaceCohortMoments(groupId, [...current.map(toInput), ...fresh]) };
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
