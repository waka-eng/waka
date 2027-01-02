/**
 * Client for `/api/introductions` — mirrors `packages/api/src/routes/introductions.ts`.
 *
 * Nothing about the other person is ever returned: not a name, not a save,
 * not a principle, not an id they hold. A person reads their own handle, the
 * stage, the one line both approved (WAKA's words, never theirs), and the
 * chat as "mine" or not.
 */
import type { ApiPeopleColour } from "./people";
import { apiPath, getJson, postJson } from "./http";

export type ApiIntroduction =
  | { id: string; stage: "visit" }
  | { id: string; stage: "waiting" }
  | { id: string; stage: "ready" }
  | { id: string; stage: "sent" }
  | { id: string; stage: "shared"; line: string | null }
  /** `shared`: a line and a chat were shared before it ended. */
  | { id: string; stage: "ended"; by: "you" | "them"; off: boolean; shared: boolean };

export interface ApiPeopleAtHome {
  offer: boolean;
  /** Somebody found and not answered yet: their colour, and nothing they wrote. */
  found: { id: string; kind: "two" | "group"; colour: ApiPeopleColour | null; topic: string | null; /** Both said yes, and this is the talk they have not opened yet. */ chat?: string } | null;
}
export interface ApiIntroductionState {
  available: boolean;
  consent: { enabled: boolean; answered: boolean };
  offerConsent: boolean;
  introduction: ApiIntroduction | null;
  /** Finding people takes the place of this (`WAKA_PEOPLE`): whether WAKA may offer it now, and who is at the door. Absent while it is off. */
  people?: ApiPeopleAtHome;
}

export interface ApiIntroductionMessage { id: string; mine: boolean; body: string; at: string }

const path = (id: string, rest: string) => apiPath(`/introductions/${encodeURIComponent(id)}/${rest}`);

export async function fetchIntroductions(signal?: AbortSignal): Promise<ApiIntroductionState> {
  return getJson<ApiIntroductionState>(apiPath("/introductions"), "Failed to load introductions", signal);
}

export async function setIntroductionConsent(enabled: boolean): Promise<void> {
  await postJson(apiPath("/introductions/consent"), { enabled }, "Failed to change introductions");
}

/** Say hello on the light only visit. Nothing is revealed by it. */
export async function sayIntroductionHello(id: string): Promise<ApiIntroduction> {
  return postJson<ApiIntroduction>(path(id, "hello"), {}, "Failed to say hello");
}

/** Exactly what the other person will see: the line, or null for light only.
 * Only once both have said hello. */
export async function previewIntroduction(id: string): Promise<{ line: string | null }> {
  return getJson<{ line: string | null }>(path(id, "preview"), "Failed to load the preview");
}

/** Send (`yes`, approving the exact previewed line) or Not now (`no`, which
 * closes this side only; the other side is told nothing). */
export async function answerIntroduction(id: string, answer: "yes" | "no", line: string | null = null): Promise<ApiIntroduction> {
  return postJson<ApiIntroduction>(path(id, "answer"), answer === "yes" ? { answer, line } : { answer }, "Failed to answer the introduction");
}

/** End it from this side; `off` also turns introductions off. */
export async function endIntroduction(id: string, off = false): Promise<ApiIntroduction> {
  return postJson<ApiIntroduction>(path(id, "end"), { off }, "Failed to end the introduction");
}

export async function dismissIntroduction(id: string): Promise<void> {
  await postJson(path(id, "dismiss"), {}, "Failed to close the introduction");
}

export async function fetchIntroductionMessages(id: string): Promise<ApiIntroductionMessage[]> {
  return (await getJson<{ messages: ApiIntroductionMessage[] }>(path(id, "messages"), "Failed to load the chat")).messages;
}

export async function sendIntroductionMessage(id: string, body: string): Promise<ApiIntroductionMessage> {
  return postJson<ApiIntroductionMessage>(path(id, "messages"), { body }, "Failed to send the message");
}
