/**
 * ═══ THE HELD ANSWERS BECOME THE FIRST THREE INSPIRATIONS ════════════════
 *
 * Runs only on rows the caller found bound to this tab's claim (`claimFor`
 * in `held-answers.ts`), handed in as read, never read twice. Each goes
 * through the same save as a signed-in answer (`saveAnswer`), with the
 * answer's OWN request id, so a reload, a second tab or the redirect back
 * from Google never makes a second copy.
 *
 * ONE TAB AT A TIME: the upload runs under a Web Lock where the browser has
 * them, asked for with a deadline, so two tabs queue and the second finds the
 * rows already confirmed. Every request has a deadline too: a hung network
 * ends as a failure the person can act on, never a wait. Progress is written
 * back as it lands, so a retry sends the same body; and only the rows
 * confirmed for THIS profile are cleared at the end.
 */
import { clearHeldAnswersSavedTo, forgetHeldClaim, markHeldUploadStarted, patchHeldAnswer, type HeldAnswer } from './held-answers';
import { saveAnswer } from './onboarding-save';

export const HELD_LOCK = 'waka-held-upload';
/** How long to wait for another tab's upload before saying so. */
const LOCK_WAIT_MS = 20_000;
/** How long one answer (its media and its save) may take. */
const ANSWER_DEADLINE_MS = 90_000;
/** One upload per profile per page: StrictMode and a fast reload both ask twice. */
const running = new Map<string, Promise<number>>();

/** Upload these held rows (claimed by `nonce`) to `profileId`. */
export function uploadHeldAnswers(profileId: string, rows: HeldAnswer[], nonce: string): Promise<number> {
  const already = running.get(profileId);
  if (already) return already;
  const locks = typeof navigator !== 'undefined' ? (navigator as Navigator & { locks?: LockManager }).locks : undefined;
  const work = locks
    ? locks.request(HELD_LOCK, { signal: AbortSignal.timeout(LOCK_WAIT_MS) }, () => upload(profileId, rows, nonce)) as unknown as Promise<number>
    : upload(profileId, rows, nonce);
  const tracked = work.finally(() => { running.delete(profileId); });
  running.set(profileId, tracked);
  return tracked;
}

async function upload(profileId: string, rows: HeldAnswer[], nonce: string): Promise<number> {
  await markHeldUploadStarted(nonce);
  for (const answer of rows) {
    if (answer.saved?.profileId === profileId) continue;
    await uploadOne(answer, profileId);
  }
  await clearHeldAnswersSavedTo(profileId);
  forgetHeldClaim();
  return rows.length;
}

async function uploadOne(answer: HeldAnswer, profileId: string): Promise<void> {
  const saved = await saveAnswer({
    profileId, requestId: answer.requestId, text: answer.text, prompt: answer.prompt,
    signal: AbortSignal.timeout(ANSWER_DEADLINE_MS),
    /* a receipt made for another account is not this account's object */
    media: answer.media.map(({ uploaded, ...item }) => (uploaded && uploaded.profileId === profileId
      ? { ...item, uploaded: { key: uploaded.key, contentType: uploaded.contentType, size: uploaded.size } } : item)),
    onUploaded: (at, receipt) => patchHeldAnswer(answer.index, { uploaded: { at, receipt: { ...receipt, profileId } } }),
    /* a held answer cannot have changed, but its id may have been spent on
       other words: the new id is kept so a retry sends the same request */
    onNewRequestId: (requestId) => patchHeldAnswer(answer.index, { requestId }),
  });
  await patchHeldAnswer(answer.index, { saved: { profileId, inspirationId: saved.id } });
}
