/**
 * Client for `/api/feedback` — mirrors `packages/api/src/routes/feedback.ts`.
 *
 * One verb: a person telling the system whether something it said about them
 * is true. It points at a signal or a top-of-mind entry, which is why it lives
 * on its own rather than under either — it is the same judgement about both.
 */

import { ApiError, apiPath, postJson, putJson } from "./http";

export type ApiFeedbackTarget = "signal" | "top_of_mind_entry" | "principle";
export type ApiFeedbackValue = "true" | "partly" | "not_true";

export interface ApiFeedback {
  id: string;
  profileId: string;
  targetType: ApiFeedbackTarget;
  targetId: string;
  value: ApiFeedbackValue;
  correctionText: string | null;
  createdAt: string;
  targetRevision?: string | null;
  /** The second answer under a True or a Partly, once given. */
  novelty?: ApiFeedbackNovelty | null;
}

/** Was it already known to them, or had they not seen it? */
export type ApiFeedbackNovelty = "knew" | "new";

export interface CreateFeedbackRequest {
  targetType: ApiFeedbackTarget;
  targetId: string;
  value: ApiFeedbackValue;
  correctionText?: string;
  targetRevision?: string;
  /** Which of the account's profiles is answering. Omit for your own. */
  profile?: string;
}

/** POST /feedback — "true", "partly", or "not true", about one thing. */
export async function createFeedback(
  input: CreateFeedbackRequest,
): Promise<ApiFeedback> {
  const body = await postJson<{ feedback: ApiFeedback }>(
    apiPath("/feedback"),
    input,
    "Failed to save feedback",
  );
  if (!body.feedback) {
    throw new ApiError({ status: 200, message: "Malformed feedback response" });
  }
  return body.feedback;
}

/**
 * PUT /feedback/:id/novelty: "I knew this" or "I hadn't seen this", about
 * the person's own Yes. On a principle the door is always there; on anything
 * else only in a cohort, so a caller outside one gets "not found".
 */
export async function answerFeedbackNovelty(feedbackId: string, novelty: ApiFeedbackNovelty): Promise<ApiFeedback> {
  const body = await putJson<{ feedback: ApiFeedback }>(apiPath(`/feedback/${feedbackId}/novelty`), { novelty }, "Failed to save feedback");
  return body.feedback;
}
