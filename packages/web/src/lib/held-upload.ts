/**
 * ═══ THE HELD ANSWERS BECOME THE FIRST THREE INSPIRATIONS ════════════════
 *
 * Runs once an account exists (password, Google, Apple, or a sign in from
 * "Want me to remember this?"). Each held answer goes through the same two
 * calls the onboarding question makes when signed in: its media through
 * `uploadInspirationMedia`, then `createInspiration` with the answer's OWN
 * request id, held since the answer was given. Saving is idempotent per
 * account on that id, so a reload, a second tab or the redirect back from
 * Google never makes a second copy.
 *
 * Progress is written back to the device as it lands (an uploaded object, a
 * confirmed save) so a failure halfway resumes where it stopped, and the
 * device copy is cleared only once EVERY answer is confirmed.
 */
import { createInspiration, type CreateInspirationRequest } from './api';
import { DraftProblem } from './draft-problem';
import { clearHeldAnswers, heldKind, readHeldAnswers, updateHeldAnswer, type HeldAnswer, type HeldMedia } from './held-answers';
import type { InspirationDraftMedia } from './inspiration-draft-store';
import { uploadInspirationMedia } from './inspiration-media-upload';

/** One upload at a time per page: StrictMode and a fast reload both ask twice. */
let running: Promise<number> | null = null;

/** Upload every held answer to `profileId`; resolves with how many there were. */
export function uploadHeldAnswers(profileId: string, signal?: AbortSignal): Promise<number> {
  if (running) return running;
  running = upload(profileId, signal).finally(() => { running = null; });
  return running;
}

async function upload(profileId: string, signal?: AbortSignal): Promise<number> {
  const held = await readHeldAnswers();
  for (const answer of held) {
    if (answer.saved?.profileId === profileId) continue;
    await uploadOne(answer, profileId, signal ?? new AbortController().signal);
  }
  if (held.length) await clearHeldAnswers();
  return held.length;
}

async function uploadOne(answer: HeldAnswer, profileId: string, signal: AbortSignal): Promise<void> {
  /* a receipt made for another account is not this account's object */
  let media: HeldMedia[] = answer.media.map((item) => (item.uploaded && item.uploaded.profileId !== profileId ? { ...item, uploaded: undefined } : item));
  const sent = await uploadInspirationMedia({
    media: media.map((item, at): InspirationDraftMedia => ({ id: String(at), type: item.type, ...(item.name ? { name: item.name } : {}), blob: item.blob,
      ...(item.uploaded ? { uploaded: { key: item.uploaded.key, contentType: item.uploaded.contentType, size: item.uploaded.size } } : {}) })),
    profileId, signal, assertCurrent: () => {}, uploading: () => {},
    persist: async (id, update) => {
      if (!update.uploaded) return;
      const at = Number(id);
      media = media.map((item, index) => (index === at ? { ...item, uploaded: { ...update.uploaded!, profileId } } : item));
      await updateHeldAnswer(answer.index, { media });
    },
  });
  const attachments: NonNullable<CreateInspirationRequest['attachments']> = sent.map((item) => {
    if (!item.uploaded || (item.type !== 'image' && item.type !== 'audio')) throw new DraftProblem('worldComposerNotUploaded');
    return { type: item.type, ...item.uploaded, ...(item.name ? { name: item.name } : {}) };
  });
  const words = answer.text.trim();
  const saved = await createInspiration(
    { text: words, kind: heldKind(words, media), source: 'app', prompt: answer.prompt, ...(attachments.length ? { attachments } : {}) },
    { profile: profileId, requestId: answer.requestId, signal },
  );
  await updateHeldAnswer(answer.index, { saved: { profileId, inspirationId: saved.id } });
}
