/** Client for `/api/people`: mirrors `packages/api/src/routes/people.ts`. */
import { apiPath, deleteJson, getJson, postJson, putJson } from "./http";

/** A colour stands for somebody in one talk only. `hue` is degrees on the wheel. */
export interface ApiPeopleColour { key: string; name: string; hue: number; shade: "pale" | "deep" | null }
/** Somebody, or some people, WAKA asks about. `waiting`: I said yes, and it is the same whatever they did. */
export interface ApiPeopleFound {
  id: string; kind: "two" | "group"; state: "asked" | "waiting"; me: ApiPeopleColour;
  person: { colour: ApiPeopleColour; name: string | null; line: string | null } | null;
  topic: string | null;
}
/** What `GET /people` holds beside the finding. */
export interface ApiPeople extends ApiPeopleFinding { found: ApiPeopleFound[]; chats: ApiPeopleChatRow[] }
export interface ApiPeopleFinding {
  finding: { on: boolean; line: string | null; revision: number; lineGone: boolean; thoughtChanged: boolean };
  offer: boolean;
  thoughts: Array<{ id: string; line: string }>;
  /** How they look to somebody else: a few of the colours they may have, and the name people in their program read. */
  seenAs: { colours: ApiPeopleColour[]; name: string | null };
  /** What they just wrote sounds like somebody who is hurt: where help is, for them alone. */
  help?: string;
}
/** Somebody who may not use this any more reads that, whatever they asked for. */
export interface ApiPeopleStopped { stopped: { text: string; writeTo: string }; /** What a meeting left with them alone. */ lines: Array<{ id: string; text: string; at: string }> }

/** The UTC minute at which it is 22:00 here. The time zone itself is not sent. */
export const nightHere = (now = new Date()): number => (((22 * 60 + now.getTimezoneOffset()) % 1440) + 1440) % 1440;

export const fetchPeople = (signal?: AbortSignal): Promise<ApiPeople | ApiPeopleStopped> => getJson(apiPath("/people"), "People did not load", signal);
export const setFinding = (change: { on: boolean; line?: string; from?: string | null; revision: number }): Promise<ApiPeopleFinding> =>
  putJson(apiPath("/people/finding"), { ...change, night: nightHere() }, "That was not changed");
export const answerFound = (id: string, answer: "yes" | "no"): Promise<{ found: ApiPeopleFound | null; chat: { id: string } | null }> =>
  postJson(apiPath(`/people/found/${encodeURIComponent(id)}/answer`), { answer }, "That was not answered");
/** Their line should not be there. The server takes the line itself; it is also a no. */
export const reportFound = (id: string, reason: ApiPeopleReason) => postJson<{ ok: true }>(apiPath(`/people/found/${encodeURIComponent(id)}/report`), { reason, words: null }, "That was not sent");

/* ── a talk ── */
export interface ApiPeoplePerson { id: string; me: boolean; colour: ApiPeopleColour; name: string | null; here: boolean }
export interface ApiPeopleMessage { id: string; by: string; body: string; at: string }
export interface ApiPeopleAnswer { text?: string; hello?: true; slots?: string[]; later?: true; yes?: boolean }
export interface ApiPeopleAsk {
  id: string; kind: "first" | "small" | "names" | "times" | "meet" | "again" | "after"; text: string; at: string;
  slots?: Array<{ key: string; text: string }>; meet?: { at: string; place: { key: string; text: string }; label: string | null };
  mine: ApiPeopleAnswer | null; answers?: Array<{ by: string; value: ApiPeopleAnswer }>; both?: true;
}
export interface ApiPeoplePlan { id: string; state: "set" | "met"; day: string | null; at: string | null; slot: { key: string; text: string } | null; place: { key: string; text: string }; label: string | null }
export interface ApiPeopleChatRow { id: string; kind: "two" | "group"; topic: string | null; people: ApiPeoplePerson[]; last: { by: string | null; text: string; at: string } | null; unread: boolean; muted: boolean; over: boolean }
export interface ApiPeopleChat extends Omit<ApiPeopleChatRow, "last"> {
  me: ApiPeoplePerson; mine: boolean; link: { until: string } | null; messages: ApiPeopleMessage[]; older: boolean; asks: ApiPeopleAsk[]; plan: ApiPeoplePlan | null;
  /** Taken back lately: ids that no page holds any more. */
  back: string[];
  /** Over, and still there to report. */
  canTell: boolean;
}
/** The talk as it is now, and beside it, once and for the writer alone, where help is. */
export interface ApiPeopleChatNow { chat: ApiPeopleChat; help?: string }

const onChat = (id: string, what = "") => apiPath(`/people/chats/${encodeURIComponent(id)}${what}`);
const press = <T = ApiPeopleChatNow>(id: string, what: string, body: object = {}): Promise<T> => postJson<T>(onChat(id, what), body, "That did not go through");
export const fetchPeopleChat = (id: string, before?: string): Promise<ApiPeopleChatNow> => getJson(onChat(id, before ? `?before=${encodeURIComponent(before)}` : ""), "The chat did not load");
export const sendPeopleMessage = (id: string, message: { id: string; body: string }) => press<{ message: ApiPeopleMessage; help?: string }>(id, "/messages", message);
export const takeMessageBack = (id: string, message: string) => press(id, "/messages/back", { message });
export const answerPeopleAsk = (id: string, ask: string, value: ApiPeopleAnswer) => press(id, "/answers", { ask, value });
export const takeAnswerBack = (id: string, ask: string) => press(id, "/answers/back", { ask });
export const sayOfPeoplePlan = (id: string, plan: string, did: "met" | "cannot") => press(id, "/plan", { plan, did });
export const readPeopleChat = (id: string, upTo: string | null) => press<{ ok: true }>(id, "/read", { upTo });
export const mutePeopleChat = (id: string, muted: boolean) => press(id, "/muted", { muted });
export const showMyName = (id: string, shown: boolean) => press(id, "/name", { shown });
export const leavePeopleChat = (id: string) => press<{ ok: true }>(id, "/leave");
export const blockPerson = (id: string, person: string) => press<{ ok: true }>(id, "/block", { person });
export type ApiPeopleReason = "unkind" | "pushing" | "minor" | "scam" | "other";
export const reportPerson = (id: string, person: string, reason: ApiPeopleReason, message: string | null) => press<{ ok: true }>(id, "/report", { person, reason, message });

/* ── a group by link ── */
/** What a link says before anybody comes in. `as`: how they would be seen; null while signed out. */
export interface ApiPeopleLink { topic: string | null; by: { name: string | null; colour: ApiPeopleColour }; as: ApiPeopleColour | null; wakaReads: true; /** They are in it already. */ chatId?: string }
/** The token is said once, here; the server keeps a hash of it. */
export const beginPeopleGroup = (topic: string, as: "colour" | "name"): Promise<ApiPeopleChatNow & { link: { token: string; until: string } }> => postJson(apiPath("/people/chats"), { topic, as, night: nightHere() }, "That was not made");
export const openPeopleLink = (token: string): Promise<{ link: ApiPeopleLink }> => postJson(apiPath("/people/links/open"), { token }, "The link did not open");
export const joinPeopleLink = (token: string, as: "colour" | "name", answer: string): Promise<ApiPeopleChatNow> => postJson(apiPath("/people/links/join"), { token, as, answer, night: nightHere() }, "That did not go through");
/** A new link: the one before opens nothing from then on. */
export const renewPeopleLink = (id: string) => press<{ link: { token: string; until: string } }>(id, "/link");
export const closePeopleLink = (id: string): Promise<{ link: null }> => deleteJson(onChat(id, "/link"), {}, "That did not go through");
