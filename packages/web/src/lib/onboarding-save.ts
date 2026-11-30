/**
 * ═══ ONE WAY AN ONBOARDING ANSWER BECOMES AN INSPIRATION ═════════════════
 *
 * Used by the question itself when signed in (`OnboardingQuestion`) and by
 * the upload of answers held on the device (`held-upload.ts`), so the two can
 * never save differently: the media go through `uploadInspirationMedia`, the
 * kind is computed one way, the question rides along as `prompt`, and the
 * request id is the answer's own.
 *
 * RETRIES SEND THE SAME BODY. Each uploaded object's receipt is handed back
 * (`onUploaded`) for the caller to keep, and passed in again on a retry, so a
 * second try names the same objects instead of new ones. An ambiguous
 * failure is reconciled inside `createInspiration` (`reconcileInspirationSave`).
 *
 * A 409 `save_request_conflict` MEANS DIFFERENT CONTENT under the same id:
 * never a success by itself. The save the id already made is fetched; if it
 * holds these same words and attachments it IS this answer, and is returned;
 * otherwise these words are saved under a new id (`onNewRequestId`), once.
 */
import { ApiError, createInspiration, fetchInspiration, fetchInspirationSaveRequest, type ApiInspiration, type CreateInspirationRequest } from './api';
import { DraftProblem } from './draft-problem';
import type { InspirationDraftMedia } from './inspiration-draft-store';
import { uploadInspirationMedia } from './inspiration-media-upload';

export interface AnswerMedia {
  type: 'image' | 'audio';
  name?: string;
  blob: Blob;
  uploaded?: { key: string; contentType: string; size: number };
}

/** What an answer is, as the create API names it. */
function answerKind(text: string, media: Array<{ type: 'image' | 'audio' }>): NonNullable<CreateInspirationRequest['kind']> {
  if (!media.length) return 'note';
  return media.length === 1 && !text.trim() ? media[0]!.type : 'mixed';
}

export async function saveAnswer(input: {
  profileId: string;
  requestId: string;
  text: string;
  prompt: string;
  media: AnswerMedia[];
  signal?: AbortSignal;
  /** An object landed: keep its receipt so a retry names the same one. */
  onUploaded?: (at: number, receipt: NonNullable<AnswerMedia['uploaded']>) => Promise<void> | void;
  /** The id was spent on other words: this answer goes on under a new one. */
  onNewRequestId?: (requestId: string) => Promise<void> | void;
}): Promise<ApiInspiration> {
  const signal = input.signal ?? new AbortController().signal;
  const sent = await uploadInspirationMedia({
    media: input.media.map((item, at): InspirationDraftMedia => ({ id: String(at), type: item.type, ...(item.name ? { name: item.name.slice(0, 255) } : {}),
      blob: item.blob, ...(item.uploaded ? { uploaded: item.uploaded } : {}) })),
    profileId: input.profileId, signal, assertCurrent: () => {}, uploading: () => {},
    persist: async (id, update) => { if (update.uploaded) await input.onUploaded?.(Number(id), update.uploaded); },
  });
  const attachments: NonNullable<CreateInspirationRequest['attachments']> = sent.map((item) => {
    if (!item.uploaded || (item.type !== 'image' && item.type !== 'audio')) throw new DraftProblem('worldComposerNotUploaded');
    return { type: item.type, ...item.uploaded, ...(item.name ? { name: item.name } : {}) };
  });
  const words = input.text.trim();
  const kind = answerKind(words, input.media);
  /* THE ANSWER KEEPS ITS QUESTION (insight goal, phase 3): the readings
     and the first hunch read what was asked, not only what was said. */
  const body: CreateInspirationRequest = { text: words, kind, source: 'app', prompt: input.prompt, ...(attachments.length ? { attachments } : {}) };
  try {
    return await createInspiration(body, { profile: input.profileId, requestId: input.requestId, signal });
  } catch (reason) {
    if (!(reason instanceof ApiError && reason.status === 409 && reason.code === 'save_request_conflict')) throw reason;
    const earlier = await fetchInspirationSaveRequest(input.requestId, { profile: input.profileId }, signal);
    const existing = await fetchInspiration(earlier.inspirationId, { profile: input.profileId }, signal);
    const sameWords = (existing.text ?? '').trim() === words;
    /* the served row does not name its stored objects, so media are compared
       by what they are: the same count of the same kinds */
    const kinds = (rows: Array<{ type: string }>) => rows.map((row) => row.type).sort().join(',');
    const sameMedia = kinds(existing.attachments ?? []) === kinds(attachments);
    if (sameWords && sameMedia) return existing;
    const fresh = crypto.randomUUID();
    await input.onNewRequestId?.(fresh);
    return createInspiration(body, { profile: input.profileId, requestId: fresh, signal });
  }
}
