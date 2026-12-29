/**
 * Is this profile in one or more cohorts, and which? Asked once per profile per
 * page, because the who-else row (task D3) asks nothing of anyone outside one.
 * While `WAKA_COHORTS` is off the door answers 404 and the answer is none.
 * Joining or leaving a cohort forgets the cache (`forgetCohortMembership`), so
 * the page need not reload.
 *
 * MULTI-COHORT SEATS (goal `broadcast-lists`, Phase 3): remembers ALL cohorts
 * this profile belongs to under `weekSeats` (migrating any legacy single
 * `weekSeat` entry automatically), so a phone in a dead hall still knows all
 * its seats and leaving one cohort drops only that cohort's seat.
 */
import { listCohortMoments, listMyCohorts, type ApiCohortMoment } from "./api/cohorts";
import { ApiError } from "./api/http";
import { readProfileText, writeProfileText, type ProfileStorageScope } from "./profile-storage";

export interface CohortSeat {
  id: string;
  name: string;
  timezone: string;
  role?: string;
  moments: ApiCohortMoment[];
}

const asked = new Map<string, Promise<{ id: string; name?: string; timezone?: string | null; role?: string }[]>>();

function mine(profileId: string): Promise<{ id: string; name?: string; timezone?: string | null; role?: string }[]> {
  let answer = asked.get(profileId);
  if (!answer) {
    const created = listMyCohorts();
    created.catch(() => {
      if (asked.get(profileId) === created) asked.delete(profileId);
    });
    asked.set(profileId, created);
    answer = created;
  }
  return answer;
}

export function inACohort(profileId: string): Promise<boolean> {
  return mine(profileId).then((cohorts) => cohorts.length > 0, () => false);
}

/** After joining, leaving, or returning to the page: the next question is asked afresh. */
export function forgetCohortMembership(profileId?: string): void {
  if (profileId) asked.delete(profileId);
  else asked.clear();
}

function normalizeSeat(raw: unknown): CohortSeat | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as { id?: unknown; name?: unknown; timezone?: unknown; role?: unknown; moments?: unknown };
  if (typeof candidate.id !== "string" || !candidate.id) return null;
  return {
    id: candidate.id,
    name: typeof candidate.name === "string" ? candidate.name : "",
    timezone: typeof candidate.timezone === "string" && candidate.timezone ? candidate.timezone : "Asia/Seoul",
    ...(typeof candidate.role === "string" ? { role: candidate.role } : {}),
    moments: Array.isArray(candidate.moments) ? (candidate.moments as ApiCohortMoment[]) : [],
  };
}

/** All cohort seats this device last saw, migrating legacy `weekSeat` if present. */
export function seatsSeen(scope: ProfileStorageScope): CohortSeat[] {
  try {
    const rawList = readProfileText(scope, "weekSeats");
    if (rawList) {
      const parsed = JSON.parse(rawList) as unknown;
      if (Array.isArray(parsed)) {
        const list = parsed.map(normalizeSeat).filter((seat): seat is CohortSeat => seat !== null);
        if (list.length) return list;
      }
    }
    const legacy = readProfileText(scope, "weekSeat");
    if (legacy) {
      const migrated = normalizeSeat(JSON.parse(legacy));
      if (migrated) {
        writeProfileText(scope, "weekSeats", JSON.stringify([migrated]));
        return [migrated];
      }
    }
    return [];
  } catch {
    return [];
  }
}

/** The primary seat this device last saw, without asking anyone. */
export function seatSeen(scope: ProfileStorageScope): CohortSeat | null {
  return seatsSeen(scope)[0] ?? null;
}

function writeSeats(scope: ProfileStorageScope, seats: CohortSeat[]): void {
  if (!seats.length) {
    writeProfileText(scope, "weekSeats", "");
    writeProfileText(scope, "weekSeat", "");
    return;
  }
  writeProfileText(scope, "weekSeats", JSON.stringify(seats));
  writeProfileText(scope, "weekSeat", JSON.stringify(seats[0]));
}

/** The device forgets all its seats (left every cohort, or the server says none). */
function forgetSeat(scope: ProfileStorageScope): void {
  writeSeats(scope, []);
}

/** The device forgets ONE cohort's seat while preserving any other seats. */
export function forgetCohortSeat(scope: ProfileStorageScope, groupId: string): CohortSeat[] {
  const remaining = seatsSeen(scope).filter((seat) => seat.id !== groupId);
  writeSeats(scope, remaining);
  return remaining;
}

/**
 * All cohort seats, asked of the server. A real answer of none forgets the
 * seats on the device; a dead network (or 408/429) falls back to the seats
 * the device last saw.
 */
export async function cohortSeats(scope: ProfileStorageScope): Promise<CohortSeat[]> {
  const previous = seatsSeen(scope);
  const previousById = new Map(previous.map((seat) => [seat.id, seat]));
  try {
    const about = mine(scope.profileId);
    const list = await about;
    if (!list.length) {
      forgetSeat(scope);
      return [];
    }
    const resolved = await Promise.all(
      list.map(async (cohort): Promise<CohortSeat> => {
        const prev = previousById.get(cohort.id);
        const moments = await listCohortMoments(cohort.id).catch(() => prev?.moments ?? []);
        return {
          id: cohort.id,
          name: cohort.name ?? prev?.name ?? "",
          timezone: cohort.timezone || prev?.timezone || "Asia/Seoul",
          ...(cohort.role || prev?.role ? { role: cohort.role ?? prev?.role } : {}),
          moments,
        };
      }),
    );
    /* They left, or joined another, while this was on its way: it is no answer about now. */
    if (asked.get(scope.profileId) !== about) return seatsSeen(scope);
    writeSeats(scope, resolved);
    return resolved;
  } catch (error) {
    /* "Later" (408, 429) is not an answer about the seat: a hall that asked at
       once lost its week on the phones that were told to wait (2026-12-29). */
    if (error instanceof ApiError && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429) {
      forgetSeat(scope);
      return [];
    }
    return previous;
  }
}

/** Primary cohort seat, preserved for single-seat callers. */
export async function cohortSeat(scope: ProfileStorageScope): Promise<CohortSeat | null> {
  const seats = await cohortSeats(scope);
  return seats[0] ?? null;
}
