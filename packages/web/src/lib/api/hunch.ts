/**
 * Client for `/api/hunch` — mirrors `packages/api/src/routes/hunches.ts`.
 *
 * A hunch is the creature's one tentative line from the first saves, before a
 * reading exists (insight goal, phase 3). Yes affirms it; Not quite carries
 * what the person says instead, and a new hunch honours it.
 */
import type { ApiFelt } from "../felt-near";
import type { LineReaction } from "../line-reactions";
import { apiPath, getJson, postJson, type ProfileScoped } from "./http";

export interface ApiHunch { id: string; body: string; inspirationIds: string[]; status: "pending";
  /** The person's next questions, written ahead with it; the chat that already stands on it. */
  asks?: string[]; chatId?: string | null;
  /** What they felt at it (`line-reactions`). */
  reaction?: LineReaction | null;
  /** Home's own: the guess they put right, once no other came. `body` is then their words. */
  old?: string }

const scoped = (path: string, options: ProfileScoped) => apiPath(`${path}${options.profile ? `?profile=${encodeURIComponent(options.profile)}` : ""}`);

/** `onFelt`: what they felt at the rest of what WAKA said, while there is no reading to bring it. */
export async function fetchHunch({ onFelt, ...options }: ProfileScoped & { onFelt?: (felt: ApiFelt | null) => void } = {}): Promise<ApiHunch | null> {
  const answer = await getJson<{ hunch: ApiHunch | null; felt?: ApiFelt }>(scoped("/hunch", options), "Failed to load the hunch");
  onFelt?.(answer.felt ?? null);
  return answer.hunch;
}

export async function answerHunch(id: string, answer: { answer: "yes" } | { answer: "not_quite"; correction: string },
  options: ProfileScoped = {}): Promise<void> {
  await postJson(scoped(`/hunch/${encodeURIComponent(id)}/answer`, options), answer, "Failed to answer the hunch");
}
