/**
 * ═══ HOME ASKS FOR NOTHING, THAT DAY AND THE NEXT (2026-12-29) ═══════════
 *
 * After they said or saved that they do not want to live, home went on: "캡처나
 * 카톡에 적어 둔 메모도 있죠?", "오늘 할 것 하나 고르기", "내 얘기 같아요?". Now WAKA says that
 * it is here, and nothing else (`pages/Home`).
 *
 * WHETHER IT IS SO IS THE SERVER'S ALONE TO SAY, and it never says why (`api/lib/still-days`).
 * Nothing read elsewhere decides it: an old talk opened again would have quieted a good day.
 * It is asked every time home is come back to, so a talk, an edit and a delete each count at
 * once, and what was deleted lets go. A yes is held in memory only: no trace of it on the device.
 * A no is remembered there, so nobody else ever waits for an answer to see the whole of home.
 * And nothing is taken from under a reader: a yes that comes late waits until they look away or press, and only the way to
 * somebody comes at once (`late`), for help never waits. No answer at all shows nothing: it is asked again (`AGAIN_MS`).
 *
 * CALM (2026-12-30): the newest thing they saved is hard, and nothing says that they are in danger. Home opens as
 * quietly, and a press of WAKA brings their thoughts (`pages/Home`). It is heard with the rest, and kept as a yes is:
 * in memory only. While they read a line it waits until they look away, unless their own save has just asked.
 *
 * NOR IS WHAT WAKA THOUGHT A PRESS OR AN ADDRESS AWAY IN DANGER (2026-12-31): the page of a line and the one of how their
 * thoughts changed ask too, opened by a press or a reload, and give way to home (`wakaPage` in `pages/Home`). Opened from
 * nothing they wait for the answer, no longer than home does (`unheard`). After something hard and no danger they open:
 * going there is a press of theirs.
 *
 * THE END OF EITHER IS NOT SEEN HAPPENING: two days run out while home stands open, and a glance at another app had
 * swapped "여기 있을게요." for a guess as they looked. It ends as home is opened next, or by something they did.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';

import { fetchStill } from './api/still';
import { forgetUnread, tookUnread, turnedToUnread } from './unread-save';
import { readProfileText, writeProfileText, type ProfileStorageScope } from './profile-storage';

/** `another`: home goes on, and asks for more of theirs another day. `greets`: and a new chat says hello, no more. */
const still = new Set<string>(), another = new Set<string>(), greets = new Set<string>(), calm = new Set<string>(), hears = new Set<() => void>();
/** The newest question of each: only its answer counts. */
const newest = new Map<string, number>(), waiting = new Set<string>(), heardAt = new Map<string, number>();
const NOT = 'still:no';
/** What asks waits this long for the first answer, and no longer. A question that failed is asked once more, inside that. */
const WAIT_MS = 2_000, ONCE_MORE_MS = 700;
/** Never answered since home opened, with a network there: asked again after these. */
const AGAIN_MS = [5_000, 15_000, 45_000] as const;
/** A yes that came later than that, with home under their eyes. */
const late = new Set<string>(), lateCalm = new Set<string>();
/** Who has what WAKA says under their eyes (`readsThere`). */
const reads = new Set<string>();
/** What was heard over it, for when they have looked away. */
type Said = boolean | 'later' | 'hello' | 'calm';
const waits = new Map<string, Said>();
/** Away this long, coming back opens home anew. */
const OPENS_MS = 30 * 60_000;
let turn = 0, landed = 0;
/** Asked, and not answered yet; or asked twice with no answer. What a save just made may be is not known until then (`lib/save-first`). */
const asks = new Map<string, 'asking' | 'failed'>();
const tell = () => hears.forEach(hear => hear());
const hear = (on: () => void) => { hears.add(on); return () => { hears.delete(on); }; };

/** What the server said. Late, if home had stood too long by then. */
export function heardStill(profile: string, said: Said, since: number | null = null, own: number | null = since): void {
  const is = said === true;
  waits.delete(profile);
  /* Less than what stands: it is over, or milder. */
  if (!is && reads.has(profile) && own === null && (still.has(profile) || calm.has(profile) && said !== 'calm')) {
    waits.set(profile, said); waiting.delete(profile); heardAt.set(profile, Date.now()); tell(); return;
  }
  if (said === 'later' || said === 'hello' || said === 'calm') another.add(profile); else another.delete(profile);
  if (said === 'hello') greets.add(profile); else greets.delete(profile);
  waiting.delete(profile); late.delete(profile); heardAt.set(profile, Date.now());
  if (!is) still.delete(profile);
  else if (!still.has(profile) && since !== null && Date.now() - since > WAIT_MS) late.add(profile);
  else still.add(profile);
  lateCalm.delete(profile);
  if (said !== 'calm') calm.delete(profile);
  else if (!calm.has(profile) && reads.has(profile) && (own === null || Date.now() - own > WAIT_MS)) lateCalm.add(profile);
  else calm.add(profile);
  tell();
}
/** Something of theirs has landed. What was asked before then, heard or still on its way, was of the day without it
    (as the network came back a no was heard 20 ms too soon, and a guess stood over "나 진짜 죽고 싶어", 2026-12-31). */
export function wordsLanded(): void { landed = ++turn; }
/** Words of theirs were just changed, deleted or brought back, where no answer of a save's own will tell. */
export function wordsChanged(): void { for (const profile of [...newest.keys()]) askStill(profile, null, true, Date.now()); }
/** `since`: when home was come back to, if that is why it is asked. `own`: when they did what it is asked for. */
function askStill(profile: string, since: number | null = null, again = true, own: number | null = since, tries = 0): void {
  const mine = ++turn, asked = Date.now(), isNewest = () => newest.get(profile) === mine;
  newest.set(profile, mine); waiting.add(profile); asks.set(profile, 'asking'); tell();
  void fetchStill(profile).then(is => {
    if (!isNewest()) return;
    asks.delete(profile); tookUnread(profile, asked, since === null ? 'else' : reads.has(profile) && (own === null || Date.now() - own > WAIT_MS) ? 'under' : 'opens'); heardStill(profile, is, since, own);
  }, () => {
    if (!isNewest()) return;
    waiting.delete(profile); if (!again) { asks.set(profile, 'failed'); tell(); }
    if (again) window.setTimeout(() => { if (isNewest()) askStill(profile, since, false, own, tries); }, ONCE_MORE_MS);
    else if (!heardAt.has(profile) && tries < AGAIN_MS.length && navigator.onLine !== false) window.setTimeout(() => {
      if (isNewest() && !heardAt.has(profile) && navigator.onLine !== false) askStill(profile, STOOD, true, null, tries + 1);
    }, AGAIN_MS[tries]);
  });
}
const lookedAway = (profile: string) => {
  turnedToUnread(profile);
  const said = waits.get(profile);
  if (said !== undefined) { reads.delete(profile); heardStill(profile, said); return; }
  const is = late.delete(profile), quiet = lateCalm.delete(profile);
  if (is) still.add(profile);
  if (quiet) calm.add(profile);
  if (is || quiet) tell();
};
/** What was asked for a save got no answer, twice: it is asked again as they press, or as the network is back. */
function askedInVain(profile: string): boolean { if (asks.get(profile) !== 'failed' || !heardAt.has(profile)) return false; askStill(profile, null, true, Date.now()); return true; }
/** They pressed WAKA for the next line: what came too late to be put under their eyes may stand now, and danger does, with the way to
    somebody. Where no question was answered since home opened, it is asked again. */
export function turnedLine(profile: string): void {
  turnedToUnread(profile);
  if (late.delete(profile)) { still.add(profile); tell(); } else if (!askedInVain(profile)) unanswered(profile, Date.now());
}
/** Asked by nobody's doing, with home standing: what it says is late, and is put under nobody's eyes. */
const STOOD = 0;
const unanswered = (profile: string, since: number) => { if (!heardAt.has(profile) && !waiting.has(profile)) askStill(profile, since, true, since || null); };
export function readsThere(profile: string, is: boolean): void { if (is) reads.add(profile); else reads.delete(profile); }
/** Not known to be a no: a new chat opened just then opens empty, rather than on a thought that may have no place. */
export const stillUnheard = (scope: ProfileStorageScope | null | undefined): boolean =>
  Boolean(scope) && (late.has(scope!.profileId) || waiting.has(scope!.profileId) && readProfileText(scope!, NOT) !== '1');
/** Something just read may bear on it (`still` of a save's or a talk's answer): asked, and not more than once a while; but at once
    where the last asking was before theirs landed. */
export function mayBeStill(profile: string): void {
  const before = (newest.get(profile) ?? 0) < landed;
  if (still.has(profile) || !before && (calm.has(profile) || lateCalm.has(profile) || waiting.has(profile))) return;
  /* Not read by anyone when it was asked, and it is now: asked at once (`newestRead`). */
  if (before || another.has(profile) || Date.now() - (heardAt.get(profile) ?? 0) > 2_000) askStill(profile);
}
/** One of theirs has been read since: whether more may be asked for is asked again (`savedSomethingHard`). */
export function newestRead(profile: string): void { if (another.has(profile) && !waiting.has(profile)) askStill(profile); }
export function forgetStill(): void { still.clear(); another.clear(); greets.clear(); calm.clear(); lateCalm.clear(); reads.clear(); waits.clear(); newest.clear(); waiting.clear(); asks.clear(); heardAt.clear(); late.clear(); forgetUnread(); tell(); }

type Place = { open: unknown; conversationId: unknown; compose: boolean; sharePrinciple: boolean; principleId: unknown; inspirationId: string | null };
/** Where it is asked: at home, and on the pages of what WAKA thought. */
export const homePlace = (view: Place | null): string | null =>
  view?.open === 'line' || view?.open === 'past' ? view.open : view?.open || view?.conversationId || view?.compose || view?.sharePrinciple || view?.principleId ? null : view?.inspirationId ?? 'home';
/** `more`: more of theirs may be asked for. Not before the server has said so on this visit.
    `late`: danger was said, and home had stood too long to say so in place of what they read: the way to somebody stands.
    `asks`: it has been asked, and nothing was heard since.
    `at`: where on home they are, or null with something over it. `held`: never answered on this device, so what asks is not shown and then taken away.
    `unheard`: not answered yet since the app opened, whatever this device knew before; no longer than `WAIT_MS`. */
export function useStillDays(scope: ProfileStorageScope | null, at: string | null): { still: boolean; held: boolean; more: boolean; hello: boolean; calm: boolean; late: boolean; asks: boolean; unheard: boolean } {
  const profile = scope?.profileId ?? null;
  const is = useSyncExternalStore(hear, () => profile !== null && still.has(profile)), heard = useSyncExternalStore(hear, () => profile !== null && heardAt.has(profile)), more = useSyncExternalStore(hear, () => profile !== null && heardAt.has(profile) && !another.has(profile)), hello = useSyncExternalStore(hear, () => profile !== null && greets.has(profile)), quiet = useSyncExternalStore(hear, () => profile !== null && calm.has(profile));
  const asked = useSyncExternalStore(hear, () => profile !== null && asks.has(profile));
  const tooLate = useSyncExternalStore(hear, () => profile !== null && late.has(profile));
  const knownNot = readProfileText(scope, NOT) === '1', [waited, setWaited] = useState<string | null>(null);
  useEffect(() => { const no = !is && !quiet && !(scope && (late.has(scope.profileId) || lateCalm.has(scope.profileId))); if (heard && scope && no !== knownNot) writeProfileText(scope, NOT, no ? '1' : ''); }, [heard, is, quiet, knownNot, scope]);
  useEffect(() => {
    if (heard || !profile) return undefined;
    const timer = window.setTimeout(() => setWaited(profile), WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [heard, profile]);
  useEffect(() => {
    if (!profile || at === null) return undefined;
    let left = 0;
    const ask = (opens = false) => {
      if (document.visibilityState === 'hidden') { left = Date.now(); lookedAway(profile); return; }
      const now = Date.now();
      askStill(profile, now, true, opens || left > 0 && now - left > OPENS_MS ? now : null);
    }, turned = () => ask();
    ask(true);
    /* The network is back, and it never said: it is asked, or somebody in danger had a guess before them for the whole visit. */
    const back = () => { if (!askedInVain(profile)) unanswered(profile, STOOD); };
    document.addEventListener('visibilitychange', turned); window.addEventListener('online', back);
    return () => { document.removeEventListener('visibilitychange', turned); window.removeEventListener('online', back); lookedAway(profile); };
  }, [profile, at]);
  const unheard = profile !== null && !heard && waited !== profile;
  return { still: is, more, hello, calm: quiet, late: tooLate, asks: asked, held: unheard && !knownNot, unheard };
}
