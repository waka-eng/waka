/**
 * ═══ THE HELD ANSWERS BECOME THE FIRST THREE INSPIRATIONS ════════════════
 *
 * Runs only when an account arrived with a fresh claim from the remember
 * beat (`freshHeldClaim`, checked by the caller). Each held answer goes
 * through the same save as a signed-in answer (`saveAnswer`), with the
 * answer's OWN request id, so a reload, a second tab or the redirect back
 * from Google never makes a second copy.
 *
 * ONE TAB AT A TIME: the upload runs under a Web Lock where the browser has
 * them, so two tabs returning at once queue, and the second finds the rows
 * already confirmed. Progress is written back to the device as it lands (a
 * media receipt, a confirmed save) in one transaction per change, so a retry
 * sends the same body; and only the rows confirmed for THIS profile are
 * cleared at the end.
 */
import { clearHeldAnswersSavedTo, forgetHeldClaim, patchHeldAnswer, readHeldAnswers, type HeldAnswer } from './held-answers';
import { saveAnswer } from './onboarding-save';

const LOCK = 'waka-held-upload';
/** One upload per profile per page: StrictMode and a fast reload both ask twice. */
const running = new Map<string, Promise<number>>();

/** Upload every held answer to `profileId`; resolves with how many there were. */
export function uploadHeldAnswers(profileId: string): Promise<number> {
  const already = running.get(profileId);
  if (already) return already;
  const locks = typeof navigator !== 'undefined' ? (navigator as Navigator & { locks?: LockManager }).locks : undefined;
  const work = locks ? locks.request(LOCK, () => upload(profileId)) as unknown as Promise<number> : upload(profileId);
  const tracked = work.finally(() => { running.delete(profileId); });
  running.set(profileId, tracked);
  return tracked;
}

async function upload(profileId: string): Promise<number> {
  const held = await readHeldAnswers();
  for (const answer of held) {
    if (answer.saved?.profileId === profileId) continue;
    await uploadOne(answer, profileId);
  }
  await clearHeldAnswersSavedTo(profileId);
  forgetHeldClaim();
  return held.length;
}

async function uploadOne(answer: HeldAnswer, profileId: string): Promise<void> {
  const saved = await saveAnswer({
    profileId, requestId: answer.requestId, text: answer.text, prompt: answer.prompt,
    /* a receipt made for another account is not this account's object */
    media: answer.media.map(({ uploaded, ...item }) => (uploaded && uploaded.profileId === profileId
      ? { ...item, uploaded: { key: uploaded.key, contentType: uploaded.contentType, size: uploaded.size } } : item)),
    onUploaded: (at, receipt) => patchHeldAnswer(answer.index, { uploaded: { at, receipt: { ...receipt, profileId } } }),
  });
  await patchHeldAnswer(answer.index, { saved: { profileId, inspirationId: saved.id } });
}
