/**
 * ═══ THE HELD ANSWERS BECOME THE FIRST THREE INSPIRATIONS ════════════════
 *
 * Runs only while this tab has a pending keep from its remember beat
 * (`pendingKeep`, checked by the caller), on the rows the caller read. Each
 * goes through the same save as a signed-in answer (`saveAnswer`), with the
 * answer's OWN request id, so a reload or the redirect back from Google
 * never makes a second copy. The rows are this tab's alone, so one upload
 * per page (single flight) is all the coordination there is.
 *
 * It can be stopped: the caller's AbortSignal reaches every request (the
 * presign, each object's PUT, the save), so "Start without these" ends an
 * upload in flight before the answers are let go. Progress is written back as
 * it lands, so a retry sends the same body; the device copy is cleared, and
 * the keep ended, only once every answer is confirmed.
 */
import { clearHeldAnswers, markKeepStarted, patchHeldAnswer, type HeldAnswer } from './held-answers';
import { saveAnswer } from './onboarding-save';

let running: { profileId: string; signal: AbortSignal; work: Promise<number> } | null = null;

/** Upload these held rows to `profileId`; resolves with how many there were.
    A second ask while one runs joins it, unless that one was stopped. */
export function uploadHeldAnswers(profileId: string, rows: HeldAnswer[], signal: AbortSignal): Promise<number> {
  if (running?.profileId === profileId && !running.signal.aborted) return running.work;
  const work = upload(profileId, rows, signal).finally(() => { if (running?.work === work) running = null; });
  running = { profileId, signal, work };
  return work;
}

async function upload(profileId: string, rows: HeldAnswer[], signal: AbortSignal): Promise<number> {
  markKeepStarted();
  for (const answer of rows) {
    signal.throwIfAborted();
    await saveAnswer({
      profileId, requestId: answer.requestId, text: answer.text, prompt: answer.prompt, signal,
      /* a receipt made for another account is not this account's object */
      media: answer.media.map(({ uploaded, ...item }) => (uploaded && uploaded.profileId === profileId
        ? { ...item, uploaded: { key: uploaded.key, contentType: uploaded.contentType, size: uploaded.size } } : item)),
      onUploaded: (at, receipt) => patchHeldAnswer(answer.index, { uploaded: { at, receipt: { ...receipt, profileId } } }),
      /* the id was spent on other words: this answer goes on under the new one */
      onNewRequestId: (requestId) => patchHeldAnswer(answer.index, { requestId }),
    });
  }
  /* every answer confirmed (a replay of a confirmed one is the same save) */
  await clearHeldAnswers();
  return rows.length;
}
