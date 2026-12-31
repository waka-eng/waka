/**
 * Client for the cohort join door — mirrors `packages/api/src/routes/cohorts.ts`
 * (goal `the-week-comes-home`). Everything behind it answers "not available"
 * while `WAKA_COHORTS` is unset on the server.
 */
import { ApiError, apiPath, getJson, postJson, putJson, requestVoid, pressedAs } from "./http";
import type { SupportedLocale } from "../locales";

export interface ApiCohortJoinPreview {
  name: string;
  notice: { version: string; locale: SupportedLocale; paragraphs: string[] };
}

export function getCohortJoinPreview(code: string, locale: SupportedLocale, signal?: AbortSignal) {
  return getJson<ApiCohortJoinPreview>(apiPath(`/groups/join/${encodeURIComponent(code)}?locale=${locale}`), "Could not open this link", signal);
}

/** `locale` is the language the notice was shown in, recorded with the yes;
    `name` is given only by a profile that has none (the door asks for one). */
export function joinCohort(code: string, noticeVersion: string, locale: SupportedLocale, name?: string) {
  return postJson<{ cohort: { id: string; name: string }; alreadyMember: boolean }>(apiPath("/groups/join"), { code, noticeVersion, locale, ...(name ? { name } : {}) }, "Could not join");
}

/** "Not now" on the notice: the cohort counts the press, with nobody in the
    count. Sent as the page leaves, and nothing waits on its answer. */
export function declineCohort(code: string): Promise<void> {
  return requestVoid(apiPath(`/groups/join/${encodeURIComponent(code)}/decline`), "POST", undefined, "Not counted", undefined, true);
}

export interface ApiWhoElsePerson { profileId: string; name: string; hue: number }

/** The person's cohorts; none while `WAKA_COHORTS` is off (the door answers 404). */
export async function listMyCohorts(signal?: AbortSignal): Promise<{ id: string; name: string; timezone: string; role?: string }[]> {
  try {
    return (await getJson<{ cohorts: { id: string; name: string; timezone: string; role?: string }[] }>(apiPath("/groups"), "Could not read cohorts", signal)).cohorts;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return [];
    throw error;
  }
}

/** Returns the cohort id if this link opens a cohort the person has already joined and consented to, else null. */
export async function joinedCohortId(code: string, signal?: AbortSignal): Promise<string | null> {
  try {
    const cohorts = (await getJson<{ cohorts: { id: string; consented?: boolean }[] }>(apiPath(`/groups?code=${encodeURIComponent(code)}`), "Could not read cohorts", signal)).cohorts;
    const match = cohorts[0];
    if (!match || match.consented === false) return null;
    return match.id;
  } catch { return null; }
}

/** For a link that has been closed: my own place behind it, or null when I have none. `consented` is false for one an admin seated who has yet to say yes. */
export async function seatBehindLink(code: string, locale: string, signal?: AbortSignal): Promise<{ id: string; consented: boolean; preview: ApiCohortJoinPreview } | null> {
  const found = await getJson<{ cohorts: Array<{ id: string; name: string; consented?: boolean }>; notice?: ApiCohortJoinPreview["notice"] }>(apiPath(`/groups?code=${encodeURIComponent(code)}&locale=${encodeURIComponent(locale)}`), "Could not read cohorts", signal);
  const mine = found.cohorts[0];
  return mine && found.notice ? { id: mine.id, consented: mine.consented !== false, preview: { name: mine.name, notice: found.notice } } : null;
}

/** Classmates who kept the same thing in the cohort (task D2): names and hues, never a count. */
export async function getWhoElse(inspirationId: string, signal?: AbortSignal): Promise<ApiWhoElsePerson[]> {
  try {
    return (await getJson<{ people: ApiWhoElsePerson[] }>(apiPath(`/inspirations/${encodeURIComponent(inspirationId)}/who-else`), "Could not read who else", signal)).people;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return [];
    throw error;
  }
}

export interface ApiCohortMoment { id: string; title: string; speaker: string | null; startsAt: string; endsAt: string; /** the program's recording is in (plan F3) */ recording?: boolean;
  /** off the schedule, and still here because this person wrote in it: nobody else is shown it */ removed?: boolean;
  /** the one team, bus or tour it is for; without one it is everybody's */ groupingId?: string;
  /** with it, whether that is mine: false is surely another's, null one I said nothing of */ mine?: boolean | null }

/** Where the caller's own address stands with the organizer's console, or 'off' where programs are not on at this site. */
export interface ApiConsoleStanding { proven: boolean; admin: boolean; organizer: boolean }
export async function readConsoleStanding(signal?: AbortSignal): Promise<ApiConsoleStanding | 'off'> {
  try {
    return await getJson<ApiConsoleStanding>(apiPath("/groups/console"), "Could not read who may open this", signal);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return 'off';
    throw error;
  }
}

/** The cohort's schedule, in order. */
export async function listCohortMoments(groupId: string, signal?: AbortSignal): Promise<ApiCohortMoment[]> {
  return (await getJson<{ moments: ApiCohortMoment[] }>(apiPath(`/groups/${encodeURIComponent(groupId)}/moments`), "Could not read the schedule", signal)).moments;
}

/** Put one of my saves in the cohort, under a moment or none. Repeating it is harmless. */
export function placeInCohort(inspirationId: string, groupId: string, momentId: string | null, signal?: AbortSignal, as?: string): Promise<void> {
  return requestVoid(apiPath(`/inspirations/${encodeURIComponent(inspirationId)}/groups/${encodeURIComponent(groupId)}${pressedAs(as)}`), "PUT",
    momentId ? { momentId } : {}, "Could not put it in the cohort", signal);
}

/** Whether this inspiration of mine is in the cohort. */
export async function readPlacement(inspirationId: string, groupId: string, signal?: AbortSignal): Promise<boolean> {
  return (await getJson<{ inCohort: boolean }>(apiPath(`/inspirations/${encodeURIComponent(inspirationId)}/groups/${encodeURIComponent(groupId)}`), "Could not read the cohort", signal)).inCohort;
}

export interface ApiCohortPerson { profileId: string; name: string; hue: number; organizer: boolean; me: boolean }

/** The cohort's people (task E4): names and hues, never a count. */
export async function listCohortPeople(groupId: string, signal?: AbortSignal): Promise<ApiCohortPerson[]> {
  return (await getJson<{ people: ApiCohortPerson[] }>(apiPath(`/groups/${encodeURIComponent(groupId)}/people`), "Could not read the cohort", signal)).people;
}

export interface ApiCohortSave { inspirationId: string; text: string; /** what it is, when it is not only words; what it holds is not in the field */ kind?: "image" | "link" | "audio" | null; saver: { profileId: string; name: string }; momentId: string | null; savedAt: string; mine: boolean }

/** What the page had last time, said back: the server then says only that it is the same, or sends what is new. */
export interface SaysSame { same: true }
/** `first`: every one of mine, and that many of the others'. Without it, all of them: only for whoever asked for more. */
const asking = ({ first, seen = "" }: { first?: number; seen?: string }) => `${first === undefined ? "" : `first=${first}&`}seen=${encodeURIComponent(seen)}`;
export interface ApiCohortField { saves: ApiCohortSave[]; /** the others have more, never how many */ more: boolean; seen: string }

/** The saves their owners put in the cohort, under one talk. */
export async function readCohortField(groupId: string, momentId: string, how: { first?: number; seen?: string } = {}, signal?: AbortSignal): Promise<ApiCohortField | SaysSame> {
  return getJson<ApiCohortField | SaysSame>(apiPath(`/groups/${encodeURIComponent(groupId)}/field?moment=${encodeURIComponent(momentId)}&${asking(how)}`), "Could not read the cohort", signal);
}

export interface ApiCohortAfter { ended: boolean; mine: Array<{ inspirationId: string; text: string; /** what the speaker was saying, as spoken and in Korean; mine alone */ quote?: string | null; quoteKo?: string | null; /** what it is, when it is not only words */ kind?: ApiCohortSave["kind"]; photoId?: string | null; alsoBy: ApiWhoElsePerson[] }>; others: ApiCohortSave[]; /** my own under the talk */ placed: ApiCohortSave[]; more: boolean; seen: string }

/** During a talk, what I took from its page that is no line of my note; after it, my marks with who else kept the same, and the classmates' saves under it. */
export async function readCohortAfter(groupId: string, momentId: string, how: { first?: number; seen?: string } = {}, signal?: AbortSignal): Promise<ApiCohortAfter | SaysSame> {
  return getJson<ApiCohortAfter | SaysSame>(apiPath(`/groups/${encodeURIComponent(groupId)}/moments/${encodeURIComponent(momentId)}/after?${asking(how)}`), "Could not read the talk", signal);
}

const recordingPath = (groupId: string, momentId: string) => apiPath(`/groups/${encodeURIComponent(groupId)}/moments/${encodeURIComponent(momentId)}/recording`);

/** The organizer's one recording of a talk (plan F3), as `lib/talk-sound` made it. The speaker has agreed. */
export async function uploadTalkRecording(groupId: string, momentId: string, sound: { wav: Blob; seconds: number }, startedAt: string): Promise<void> {
  const ticket = await postJson<{ uploadUrl: string; headers: Record<string, string> }>(recordingPath(groupId, momentId), { startedAt, seconds: sound.seconds, speakerSaidYes: true }, "Could not send the recording");
  const sent = await fetch(ticket.uploadUrl, { method: "PUT", headers: ticket.headers, body: sound.wav });
  if (!sent.ok) throw new Error("Could not send the recording");
  await postJson(`${recordingPath(groupId, momentId)}/arrived`, {}, "Could not send the recording");
}

/** Or its transcript, as `lib/talk-transcript` read it: timed lines without names. The speaker has agreed. */
export function sendTalkTranscript(groupId: string, momentId: string, lines: Array<{ from: number; to: number; text: string; bySpeaker?: boolean }>, startedAt: string): Promise<unknown> {
  return postJson(`${recordingPath(groupId, momentId)}/transcript`, { startedAt, lines, speakerSaidYes: true }, "Could not send the transcript");
}

/** The speaker changed their mind: the sound and every quote made from it go. */
export function takeDownTalkRecording(groupId: string, momentId: string): Promise<void> {
  return requestVoid(recordingPath(groupId, momentId), "DELETE", undefined, "Could not take the recording down");
}

/** Take one of my saves out of the cohort; it stays mine. Works with the flag off. */
export function takeOutOfCohort(inspirationId: string, groupId: string, as?: string): Promise<void> {
  return requestVoid(apiPath(`/inspirations/${encodeURIComponent(inspirationId)}/groups/${encodeURIComponent(groupId)}${pressedAs(as)}`), "DELETE", undefined, "Could not take it out");
}

/** Leave: the seat, the consent and every save in the cohort go. Works with the flag off. */
export function leaveCohort(groupId: string): Promise<void> {
  return requestVoid(apiPath(`/groups/${encodeURIComponent(groupId)}/leave`), "POST", {}, "Could not leave");
}

/* ═══ PODS (task F4, ruling 2) ═══════════════════════════════════════════ */

export interface ApiPodStanding {
  optedIn: boolean;
  city: string | null;
  pod: { line: string | null;
    /** The pod's one small thing to make together (plan F5); its answer is the pod's. */
    step: { body: string; answer: "done" | "not_for_me" | null } | null;
    /** Somebody in it pressed that they met today. */
    met?: boolean;
    /** In person or online, as the one who pressed said. */
    metHow?: "in_person" | "online" | null;
    members: Array<{ profileId: string; name: string; hue: number; me: boolean }> } | null;
}

/** We met today: the pod's, by any member; false takes it back. */
export function setPodMet(groupId: string, met: boolean, how: "in_person" | "online" | undefined, as: string): Promise<ApiPodStanding> {
  return putJson<ApiPodStanding>(apiPath(`/groups/${encodeURIComponent(groupId)}/pod-met${pressedAs(as)}`), { met, ...(how ? { how } : {}) }, "Could not keep that you met");
}

/** The pod's Done / Not for me, pressed by any member; pressing the other one changes it. */
export function answerPodStep(groupId: string, answer: "done" | "not_for_me", as: string): Promise<ApiPodStanding> {
  return putJson<ApiPodStanding>(apiPath(`/groups/${encodeURIComponent(groupId)}/pod-step/answer${pressedAs(as)}`), { answer }, "Could not answer");
}

/** The organizer's: a step for every approved pod that has none. */
/** Asks for a step for every approved pod that has none; `asked` is how
 * many. The queue writes them; each pod sees its step on its page. */
export function writePodSteps(groupId: string): Promise<{ asked: number }> {
  return postJson<{ asked: number }>(apiPath(`/groups/${encodeURIComponent(groupId)}/pod-steps`), {}, "Could not write the steps");
}

/** My yes to a pod, and my pod once the organizer approved it. */
export function readPodStanding(groupId: string, signal?: AbortSignal): Promise<ApiPodStanding> {
  return getJson<ApiPodStanding>(apiPath(`/groups/${encodeURIComponent(groupId)}/pod`), "Could not read the pod", signal);
}

/** Say yes to a pod, with a city if I like. Its partner is `sayNoToPod`. */
export function sayYesToPod(groupId: string, city: string | null, as?: string): Promise<ApiPodStanding> {
  return putJson<ApiPodStanding>(apiPath(`/groups/${encodeURIComponent(groupId)}/pod-yes${pressedAs(as)}`), { city }, "Could not say yes");
}

/** Take back my yes: out of anything still waiting. Works with the flag off. */
export function sayNoToPod(groupId: string, as?: string): Promise<void> {
  return requestVoid(apiPath(`/groups/${encodeURIComponent(groupId)}/pod-yes${pressedAs(as)}`), "DELETE", undefined, "Could not say no");
}

/* ═══ MEETINGS DURING THE WEEK (Phase 9) ═════════════════════════════════ */

export type ApiMeetingAnswer = "keep_talking" | "not_now";
export interface ApiMeeting {
  id: string;
  with: { profileId: string; name: string; hue: number };
  suggestedAt: string;
  /** My own press only; never the other person's. */
  mine: ApiMeetingAnswer | null;
  /** True only when both said keep talking. */
  both: boolean;
}

export function readMyMeetings(groupId: string, signal?: AbortSignal): Promise<ApiMeeting[]> {
  return getJson<{ meetings: ApiMeeting[] }>(apiPath(`/groups/${encodeURIComponent(groupId)}/meetings`), "Could not read the meetings", signal).then((r) => r.meetings);
}

/** My one press after meeting; pressing the other one changes it. */
export function answerMeeting(groupId: string, meetingId: string, answer: ApiMeetingAnswer, as?: string): Promise<ApiMeeting[]> {
  return putJson<{ meetings: ApiMeeting[] }>(apiPath(`/groups/${encodeURIComponent(groupId)}/meetings/${encodeURIComponent(meetingId)}/answer${pressedAs(as)}`), { answer }, "Could not answer").then((r) => r.meetings);
}

/** The server sends null for a figure about fewer than five people (`heldBack`). Such a figure is not in the
 * list at all: no row, so no blank to wonder about and no 0 that would be untrue. */
const toldOnly = <K extends string>(figures: Record<K, number | null>) =>
  Object.fromEntries(Object.entries(figures).filter(([, count]) => count !== null)) as Record<K, number>;
export interface ApiMeetingTotals { suggested: number; answered: number; mutual: number; people: number }

export function readMeetingTotals(groupId: string, signal?: AbortSignal): Promise<ApiMeetingTotals> {
  return getJson<Record<keyof ApiMeetingTotals, number | null>>(apiPath(`/groups/${encodeURIComponent(groupId)}/meeting-totals`), "Could not read the totals", signal).then(toldOnly);
}

/** The organizer asks for one round of suggestions. */
export function suggestMeetings(groupId: string): Promise<{ /** Null: some, and too few people in it or left out of it to say how many. */ suggested: number | null; totals: ApiMeetingTotals }> {
  return postJson<{ suggested: number | null; totals: Record<keyof ApiMeetingTotals, number | null> }>(apiPath(`/groups/${encodeURIComponent(groupId)}/meetings`), {}, "Could not suggest")
    .then((round) => ({ ...round, totals: toldOnly(round.totals) }));
}

/* ═══ THE ORGANIZER'S CONSOLE (task G1) ══════════════════════════════════ */

export interface ApiCohortRoster {
  joinCode: string | null;
  /** Whether the link still lets new people in; left out, it does. */
  joinOpen?: boolean;
  /** Whether whoever asks may close the link here, or open it again; left out, they may not. */
  linkCloses?: boolean;
  name: string;
  timezone: string | null;
  people: Array<{ profileId: string; name: string; organizer: boolean; joinedAt: string | null;
    consent: { version: string; locale: string | null; acceptedAt: string | null } | null; podYes: boolean; inPod: boolean }>;
  counts: { students: number; consented: number; podYes: number; inPods: number; cohortSaves: number; studentsWhoPlaced: number };
  /** How far the program is into what WAKA may do in a month. Left out by an older server. */
  spent?: 'half' | 'most' | 'all' | null;
}

export function readCohortRoster(groupId: string, signal?: AbortSignal): Promise<ApiCohortRoster> {
  return getJson<ApiCohortRoster>(apiPath(`/groups/${encodeURIComponent(groupId)}/roster`), "Could not read the roster", signal);
}

export interface ApiPodPerson { profileId: string; name: string; hue: number; city: string | null }
export interface ApiPodProposal {
  id: string; status: "proposed" | "approved" | "rejected"; line: string | null; proposedAt: string; decidedAt: string | null;
  members: ApiPodPerson[];
  trace: { rule: string; read: string; meanAffinity: number; members: Array<{ profileId: string; cohortSaves: string[]; moments: string[]; city: string | null }>; unplaced: string[] };
  /** Words two or more members put in the cohort that few others did, and up to three of their cohort saves holding them. */
  why?: { words: string[]; saves: Array<{ profileId: string; inspirationId: string; text: string }> };
}
export interface ApiPodReview { proposals: ApiPodProposal[]; waiting: ApiPodPerson[] }

export function readPodReview(groupId: string, signal?: AbortSignal): Promise<ApiPodReview> {
  return getJson<ApiPodReview>(apiPath(`/groups/${encodeURIComponent(groupId)}/pod-proposals`), "Could not read the proposals", signal);
}

/** Ask the former again: what still waits is replaced; approved pods stay. */
export function proposePods(groupId: string): Promise<ApiPodReview> {
  return postJson<ApiPodReview>(apiPath(`/groups/${encodeURIComponent(groupId)}/pod-proposals`), {}, "Could not propose");
}

/** Approve (with any change to members or line) or reject one proposal. */
export function decidePodProposal(groupId: string, proposalId: string, decision: { approve: boolean; line?: string | null; members?: string[] }): Promise<ApiPodReview> {
  return postJson<ApiPodReview>(apiPath(`/groups/${encodeURIComponent(groupId)}/pod-proposals/${encodeURIComponent(proposalId)}/decision`), decision, "Could not decide");
}

/** Make a cohort (an organizer's address only). */
export function createCohort(name: string, timezone: string): Promise<{ cohort: { id: string; name: string; joinCode: string; timezone: string } }> {
  return postJson(apiPath("/groups"), { name, timezone }, "Could not make the cohort");
}

export type ApiGroupingKind = "team" | "bus" | "tour";
/** One team, bus or tour of the program, and whether I said it is mine. */
export interface ApiGrouping { id: string; kind: ApiGroupingKind; label: string; mine: boolean }
/** The organizer's: how many picked it, null while a number of that kind would be small enough to point at somebody. */
export interface ApiGroupingTotal { id: string; kind: ApiGroupingKind; label: string; people: number | null }
const groupingsPath = (groupId: string, rest = "") => apiPath(`/groups/${encodeURIComponent(groupId)}/groupings${rest}`);

export async function readGroupings(groupId: string, signal?: AbortSignal): Promise<ApiGrouping[]> {
  return (await getJson<{ groupings: ApiGrouping[] }>(groupingsPath(groupId), "Could not read the teams", signal)).groupings;
}
/** What I am in, all of it at once: what is not named here is taken back. */
export async function saveMyGroupings(groupId: string, groupingIds: string[]): Promise<ApiGrouping[]> {
  return (await putJson<{ groupings: ApiGrouping[] }>(groupingsPath(groupId, "/mine"), { groupingIds }, "Could not keep it")).groupings;
}
export async function readGroupingDesk(groupId: string, signal?: AbortSignal): Promise<{ groupings: ApiGroupingTotal[]; /** whether one may be added: not before the program's notice names them */ open: boolean }> {
  const { groupings, open } = await getJson<{ groupings: ApiGroupingTotal[]; open?: boolean }>(apiPath(`/groups/${encodeURIComponent(groupId)}/grouping-totals`), "Could not read the teams", signal);
  return { groupings, open: open === true };
}
export const readGroupingTotals = async (groupId: string, signal?: AbortSignal): Promise<ApiGroupingTotal[]> => (await readGroupingDesk(groupId, signal)).groupings;
/** Replace the list. One with a moment on the schedule cannot be left out (409, `grouping_has_moments`). */
export async function replaceGroupings(groupId: string, groupings: Array<{ id?: string; kind: ApiGroupingKind; label: string }>): Promise<ApiGroupingTotal[]> {
  return (await putJson<{ groupings: ApiGroupingTotal[] }>(groupingsPath(groupId), { groupings }, "Could not keep the teams")).groupings;
}

/** Replace the week's schedule. A talk holding saves cannot be removed (409). */
export async function replaceCohortMoments(groupId: string, moments: Array<{ id?: string; title: string; speaker?: string | null; startsAt: string; endsAt: string; groupingId?: string | null }>): Promise<ApiCohortMoment[]> {
  return (await putJson<{ moments: ApiCohortMoment[] }>(apiPath(`/groups/${encodeURIComponent(groupId)}/moments`), { moments }, "Could not keep the schedule")).moments;
}

/* ── the week's reading (plan F2): mine only ─────────────────────────── */

export type ApiWeekVerdict = "true" | "partly" | "not_true";
export interface ApiWeekReading {
  id: string;
  body: string;
  writtenAt: string;
  /** The saves it rests on, in my own words, each with the talk it was saved in (null: my own time). */
  saves: Array<{ id: string; text: string; talk: string | null }>;
  verdict: ApiWeekVerdict | null;
  novelty: "knew" | "new" | null;
  /** Saves kept since it was written: a newer one can be asked for. */
  newer: boolean;
}
/** `asked`: the queue writes it; the reading lands on a later read. */
export type ApiWeekOutcome = "asked" | "current" | "too_few" | "unavailable";

export function readWeekReading(groupId: string, signal?: AbortSignal): Promise<ApiWeekReading | null> {
  return getJson<{ reading: ApiWeekReading | null }>(apiPath(`/groups/${encodeURIComponent(groupId)}/week-reading`), "Could not read the week", signal).then((r) => r.reading);
}

/** The same, looked for after asking: `writing` is whether the one asked for is still being written. */
export function readAskedWeek(groupId: string, signal?: AbortSignal): Promise<{ reading: ApiWeekReading | null; writing?: boolean }> {
  return getJson(apiPath(`/groups/${encodeURIComponent(groupId)}/week-reading`), "Could not read the week", signal);
}

/** Whether there are saves enough to read a week from: asked before the page offers to. */
export function readWeekOffer(groupId: string, signal?: AbortSignal): Promise<boolean> {
  return getJson<{ offered: boolean }>(apiPath(`/groups/${encodeURIComponent(groupId)}/week-reading/offer`), "Could not read the week", signal).then((r) => r.offered);
}

/** Asked for by the student; a reading newer than the newest save is returned as it is. */
export function askWeekReading(groupId: string): Promise<{ outcome: ApiWeekOutcome; reading: ApiWeekReading | null }> {
  return postJson<{ outcome: ApiWeekOutcome; reading: ApiWeekReading | null }>(apiPath(`/groups/${encodeURIComponent(groupId)}/week-reading`), {}, "Could not read the week");
}

/** One answer per reading, kept on the server; pressing again replaces it. */
export function answerWeekReading(groupId: string, readingId: string, verdict: ApiWeekVerdict, novelty: "knew" | "new" | null, as: string): Promise<ApiWeekReading | null> {
  return putJson<{ reading: ApiWeekReading | null }>(apiPath(`/groups/${encodeURIComponent(groupId)}/week-reading/${encodeURIComponent(readingId)}/answer${pressedAs(as)}`), { verdict, novelty }, "Could not answer").then((r) => r.reading);
}

/* ── tonight's line (plan F1): mine only, written in the evening ─────── */

export interface ApiTonightLine extends Pick<ApiWeekReading, "id" | "body" | "saves" | "verdict" | "novelty"> {
  /** The evening it was written, as a date where the cohort is. */
  evening: string;
}

export function readTonightLine(groupId: string, signal?: AbortSignal): Promise<ApiTonightLine | null> {
  return getJson<{ line: ApiTonightLine | null }>(apiPath(`/groups/${encodeURIComponent(groupId)}/tonight`), "Could not read tonight's line", signal).then((r) => r.line);
}

/** One answer per line, kept on the server; pressing again replaces it. */
export function answerTonightLine(groupId: string, lineId: string, verdict: ApiWeekVerdict, novelty: "knew" | "new" | null, as: string): Promise<ApiTonightLine | null> {
  return putJson<{ line: ApiTonightLine | null }>(apiPath(`/groups/${encodeURIComponent(groupId)}/tonight/${encodeURIComponent(lineId)}/answer${pressedAs(as)}`), { verdict, novelty }, "Could not answer").then((r) => r.line);
}

export interface ApiReadingTotals { eveningsRead: number; eveningsSaid: number; eveningsTrue: number; eveningsPartly: number; eveningsNotTrue: number; minSaves: number; students: number; saves: number; readSaves: number; days: number; keepers: number; read: number; answered: number; true: number; partly: number; notTrue: number; knew: number; new: number }

/** The organizer's: outcome 1 counted, nobody named. */
export function readReadingTotals(groupId: string, signal?: AbortSignal): Promise<ApiReadingTotals> {
  return getJson<Record<keyof ApiReadingTotals, number | null>>(apiPath(`/groups/${encodeURIComponent(groupId)}/reading-totals`), "Could not read the totals", signal).then(toldOnly);
}

/** What stayed of a program, counted once when the question has closed; null: too few to tell. */
export type ApiProgramMonthOn = { state: "early" | "too_few" } | ({ state: "counted"; countedAt: string } & Record<"asked" | "answered" | "did" | "still" | "quiet" | "neverOpened", number | null>);
export function readProgramMonthOn(groupId: string, signal?: AbortSignal): Promise<ApiProgramMonthOn> {
  return getJson<ApiProgramMonthOn>(apiPath(`/groups/${encodeURIComponent(groupId)}/month-on`), "Could not read the totals", signal);
}

/* ── A principle its owner put in the cohort (goal `principles-find-people`, phase 5) ── */

/** The wording of the yes asked at the moment of sharing (`principleCohortAsk`); the server refuses any other. */
const PRINCIPLE_SHARE_CONSENT_VERSION = "principle-share-2026-12-27";

/** What a classmate shared: the sentence, its trade-off, a name and a hue. Nothing behind it. */
export interface ApiSharedPrinciple { profileId: string; name: string; hue: number; statement: string; chosenOver: string | null }
/** A classmate whose shared principle chooses the same way as one of mine: a name and a hue. Never a count. */
export interface ApiSameWayPerson { profileId: string; name: string; hue: number }
export interface ApiSharedPrinciples { mine: Array<{ principleId: string; sameWay?: ApiSameWayPerson[] }>; shared: ApiSharedPrinciple[] }

/** Which of my principles stand in the cohort, and classmates' once one of mine does. Null while the door is not there (either flag off). */
export async function readSharedPrinciples(groupId: string, signal?: AbortSignal): Promise<ApiSharedPrinciples | null> {
  try {
    return await getJson<ApiSharedPrinciples>(apiPath(`/groups/${encodeURIComponent(groupId)}/principles`), "The cohort did not answer", signal);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}

/** The yes: this exact sentence (its revision), under the wording shown, in the language it was read in. */
export function putPrincipleInCohort(groupId: string, principleId: string, statementRevision: string, locale: SupportedLocale): Promise<void> {
  return requestVoid(apiPath(`/groups/${encodeURIComponent(groupId)}/principles/${encodeURIComponent(principleId)}`), "PUT",
    { statementRevision, consentVersion: PRINCIPLE_SHARE_CONSENT_VERSION, locale }, "The cohort did not take it");
}

/** One press, at once. */
export function takePrincipleOutOfCohort(groupId: string, principleId: string, as?: string): Promise<void> {
  return requestVoid(apiPath(`/groups/${encodeURIComponent(groupId)}/principles/${encodeURIComponent(principleId)}${pressedAs(as)}`), "DELETE", undefined, "The cohort still holds it");
}
