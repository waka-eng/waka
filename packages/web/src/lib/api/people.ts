/** Client for `/api/people`: mirrors `packages/api/src/routes/people.ts`. */
import { apiPath, getJson, postJson, putJson } from "./http";

/** A colour stands for somebody in one talk only. `hue` is degrees on the wheel. */
export interface ApiPeopleColour { key: string; name: string; hue: number; shade: "pale" | "deep" | null }
/** Somebody, or some people, WAKA asks about. `waiting`: I said yes, and it is the same whatever they did. */
export interface ApiPeopleFound {
  id: string; kind: "two" | "group"; state: "asked" | "waiting"; me: ApiPeopleColour;
  person: { colour: ApiPeopleColour; name: string | null; line: string | null } | null;
  topic: string | null;
}
/** What `GET /people` holds beside the finding. */
export interface ApiPeople extends ApiPeopleFinding { found: ApiPeopleFound[] }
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
