/** Counts for the console's overview, for tests: everything is nothing until a test says otherwise. */
import type { ApiAdminJourney, ApiAdminTotals, JourneyGroup, JourneyJoiners, JourneyStop, JourneyWeek } from "../../src/lib/api/admin-analytics";

const said = () => ({ me: 0, moved: 0, think: 0, try: 0, partly: 0, no: 0 });
const did = (over: Partial<JourneyStop["did"]> = {}) => ({ answered: 0, savedThree: 0, chatted: 0, share: 0, photo: 0, voice: 0, ...over });
export const answered = (over: Partial<Record<"save" | "guess" | "home" | "week", Partial<ReturnType<typeof said>>>>) =>
  ({ save: { ...said(), ...over.save }, guess: { ...said(), ...over.guess }, home: { ...said(), ...over.home }, week: { ...said(), ...over.week } });
export const week = (over: Partial<Omit<JourneyWeek, "ways">> & { ways?: Partial<JourneyWeek["ways"]> } = {}): JourneyWeek => ({
  took: 0, stayed: 0, fresh: 0, back: 0, quiet: 0, days: Array(7).fill(0), answers: answered({}), times: Array(56).fill(0), ...over,
  ways: { words: 0, photo: 0, link: 0, voice: 0, file: 0, chat: 0, share: 0, list: 0, ...over.ways },
});
export const stop = (people = 0, cameBack = 0, over: { saves?: number; did?: Partial<JourneyStop["did"]>; back?: Partial<JourneyStop["did"]> } = {}): JourneyStop =>
  ({ people, saves: over.saves ?? 0, cameBack, did: did(over.did), didAndCameBack: did(over.back) });
export const joiners = (at: number, over: Partial<JourneyJoiners> = {}): JourneyJoiners =>
  ({ joined: 0, kept: Array(Math.min(at, 8)).fill(0), stops: at < 1 ? null : [stop(), stop(), stop(), stop()].map((one) => (at < 2 ? { ...one, cameBack: null, didAndCameBack: null } : one)), ...over });
export const group = (over: { weeks?: Record<number, JourneyWeek>; joiners?: Record<number, Partial<JourneyJoiners>> } = {}): JourneyGroup => ({
  weeks: Array.from({ length: 13 }, (_, at) => over.weeks?.[at] ?? week()), joiners: Array.from({ length: 17 }, (_, at) => joiners(at, over.joiners?.[at])),
});
const day = (back: number) => new Date(Date.UTC(2027, 0, 19 - back)).toISOString().slice(0, 10);
export const journey = (program = group(), other = group()): ApiAdminJourney => ({
  weeks: Array.from({ length: 17 }, (_, at) => ({ from: day(at * 7 + 6), to: day(at * 7) })), groups: { program, other },
});
export const totals = (over: Partial<ApiAdminTotals> = {}): ApiAdminTotals => ({
  accounts: 48, newAccounts: { yesterday: 2, week: 9 }, firstDay: { joined: 7, saved: 5, gotLine: 4 }, returning: 11, tookPart: 14,
  daily: Array.from({ length: 7 }, (_, at) => ({ from: day(6 - at), to: day(6 - at), opened: 8 + at, tookPart: 5 + at, joined: at % 3, saved: 10 + at })),
  weekly: Array.from({ length: 12 }, (_, at) => ({ from: day((11 - at) * 7 + 6), to: day((11 - at) * 7), opened: at < 5 ? null : 10 + at, tookPart: 3 + at, joined: at, saved: 40 + at })),
  opened: { yesterday: 10, week: 15, month: 28 }, openedSince: "2026-12-01", guests: null, inspirations: { total: 420, week: 86, yesterday: 13, ownWeek: 71, fromListsWeek: 15 },
  savers: { people: 14, middle: 3 }, layers: { inspirations: 40, signals: 22, activeSignals: 51, topOfMind: 18, principles: 9, heldPrinciples: 12 },
  chats: { peopleWeek: 12, messagesWeek: 74, medianPerPerson: 4, totalMessages: 310 }, mcp: { peopleMonth: 6, readsMonth: 45 }, weekReadings: { given: 12, answered: 8 }, putRight: 6,
  work: { lineMedianMs: 18_000, lineP90Ms: 32_000, days: Array.from({ length: 7 }, (_, at) => ({ day: day(6 - at), lineMedianMs: at === 2 ? null : 17_000 + at * 1000, saves: 10, noLine: at === 3 ? 2 : 0, replies: 5, failedReplies: at === 6 ? 1 : 0, failedWork: 0 })) },
  ...over,
});
