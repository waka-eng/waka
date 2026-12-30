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
 * And nothing is taken from under a reader: a yes that comes late waits until they look away.
 */
import { useEffect, useState, useSyncExternalStore } from 'react';

import { fetchStill } from './api/still';
import { readProfileText, writeProfileText, type ProfileStorageScope } from './profile-storage';

/** `another`: home goes on, and asks for more of theirs another day. `greets`: and a new chat says hello, no more. */
const still = new Set<string>(), another = new Set<string>(), greets = new Set<string>(), hears = new Set<() => void>();
/** The newest question of each: only its answer counts. */
const newest = new Map<string, number>(), waiting = new Set<string>(), heardAt = new Map<string, number>();
const NOT = 'still:no';
/** What asks waits this long for the first answer, and no longer. A question that failed is asked once more, inside that. */
const WAIT_MS = 2_000, ONCE_MORE_MS = 700;
/** A yes that came later than that, with home under their eyes. */
const late = new Set<string>();
let turn = 0;
const tell = () => hears.forEach(hear => hear());
const hear = (on: () => void) => { hears.add(on); return () => { hears.delete(on); }; };

/** What the server said. Late, if home had stood too long by then. */
export function heardStill(profile: string, said: boolean | 'later' | 'hello', since: number | null = null): void {
  const is = said === true;
  if (said === 'later' || said === 'hello') another.add(profile); else another.delete(profile);
  if (said === 'hello') greets.add(profile); else greets.delete(profile);
  waiting.delete(profile); late.delete(profile); heardAt.set(profile, Date.now());
  if (!is) still.delete(profile);
  else if (!still.has(profile) && since !== null && Date.now() - since > WAIT_MS) late.add(profile);
  else still.add(profile);
  tell();
}
/** Words of theirs were just changed or deleted. */
export function wordsChanged(): void { for (const profile of heardAt.keys()) askStill(profile); }
/** `since`: when home was come back to, if that is why it is asked. */
function askStill(profile: string, since: number | null = null, again = true): void {
  const mine = ++turn, isNewest = () => newest.get(profile) === mine;
  newest.set(profile, mine); waiting.add(profile);
  void fetchStill(profile).then(is => {
    if (!isNewest()) return;
    heardStill(profile, is, since);
  }, () => {
    if (!isNewest()) return;
    waiting.delete(profile);
    if (again) window.setTimeout(() => { if (isNewest()) askStill(profile, since, false); }, ONCE_MORE_MS);
  });
}
const lookedAway = (profile: string) => { if (late.delete(profile)) { still.add(profile); tell(); } };
/** Not known to be a no: a new chat opened just then opens empty, rather than on a thought that may have no place. */
export const stillUnheard = (scope: ProfileStorageScope | null | undefined): boolean =>
  Boolean(scope) && (late.has(scope!.profileId) || waiting.has(scope!.profileId) && readProfileText(scope!, NOT) !== '1');
/** Something just read may bear on it (`still` of a save's or a talk's answer): asked, and not more than once a while. */
export function mayBeStill(profile: string): void { if (!still.has(profile) && !waiting.has(profile) && Date.now() - (heardAt.get(profile) ?? 0) > 2_000) askStill(profile); }
/** One of theirs has been read since: whether more may be asked for is asked again (`savedSomethingHard`). */
export function newestRead(profile: string): void { if (another.has(profile) && !waiting.has(profile)) askStill(profile); }
export function forgetStill(): void { still.clear(); another.clear(); greets.clear(); newest.clear(); waiting.clear(); heardAt.clear(); late.clear(); tell(); }

type Place = { open: unknown; conversationId: unknown; compose: boolean; sharePrinciple: boolean; principleId: unknown; inspirationId: string | null };
export const homePlace = (view: Place | null): string | null =>
  view?.open || view?.conversationId || view?.compose || view?.sharePrinciple || view?.principleId ? null : view?.inspirationId ?? 'home';
/** `more`: more of theirs may be asked for. Not before the server has said so on this visit.
    `at`: where on home they are, or null with something over it. `held`: never answered on this device, so what asks is not shown and then taken away. */
export function useStillDays(scope: ProfileStorageScope | null, at: string | null): { still: boolean; held: boolean; more: boolean; hello: boolean } {
  const profile = scope?.profileId ?? null;
  const is = useSyncExternalStore(hear, () => profile !== null && still.has(profile)), heard = useSyncExternalStore(hear, () => profile !== null && heardAt.has(profile)), more = useSyncExternalStore(hear, () => profile !== null && heardAt.has(profile) && !another.has(profile)), hello = useSyncExternalStore(hear, () => profile !== null && greets.has(profile));
  const knownNot = readProfileText(scope, NOT) === '1', [waited, setWaited] = useState<string | null>(null);
  useEffect(() => { const no = !is && !(scope && late.has(scope.profileId)); if (heard && scope && no !== knownNot) writeProfileText(scope, NOT, no ? '1' : ''); }, [heard, is, knownNot, scope]);
  useEffect(() => {
    if (heard || knownNot || !profile) return undefined;
    const timer = window.setTimeout(() => setWaited(profile), WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [heard, knownNot, profile]);
  useEffect(() => {
    if (!profile || at === null) return undefined;
    const ask = () => { if (document.visibilityState === 'hidden') lookedAway(profile); else askStill(profile, Date.now()); };
    ask();
    document.addEventListener('visibilitychange', ask);
    return () => { document.removeEventListener('visibilitychange', ask); lookedAway(profile); };
  }, [profile, at]);
  return { still: is, more, hello, held: profile !== null && !heard && !knownNot && waited !== profile };
}
