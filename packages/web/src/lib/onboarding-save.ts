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
 * second try names the same objects instead of new ones. And a 409
 * `save_request_conflict` for a request the server already saved is that
 * save, found: it is answered with the saved inspiration, never retried into
 * a loop.
 */
import { ApiError, createInspiration, fetchInspirationSaveRequest, type ApiInspiration, type CreateInspirationRequest } from './api';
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
  try {
    return await createInspiration(
      /* THE ANSWER KEEPS ITS QUESTION (insight goal, phase 3): the readings
         and the first hunch read what was asked, not only what was said. */
      { text: words, kind, source: 'app', prompt: input.prompt, ...(attachments.length ? { attachments } : {}) },
      { profile: input.profileId, requestId: input.requestId, signal },
    );
  } catch (reason) {
    if (!(reason instanceof ApiError && reason.status === 409 && reason.code === 'save_request_conflict')) throw reason;
    const saved = await fetchInspirationSaveRequest(input.requestId, { profile: input.profileId }, signal);
    return { id: saved.inspirationId, profileId: input.profileId, text: words, kind, source: 'app' } as ApiInspiration;
  }
}
