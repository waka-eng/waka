/** FROM THE DOOR TO THE PERSON (`shares-waiting` holds both places). By itself, because
 * the reader of brought notes comes with it, and only home needs that. */
import { readBrought } from './many-notes';
import type { ProfileStorageScope } from './profile-storage';
import { holdSharedPictures, keepOnlySharedPictures, letSharedPicturesGo } from './shared-pictures';
import { keepWaiting, setTheDoor, sharedText, sharesAtTheDoor, sharesWaiting, SHARES_MOST, type SharedPayload, type WaitingShare } from './shares-waiting';

/**
 * A CHAT WITH SOMEBODY ELSE'S WORDS IS NOT TAKEN (2026-12-29). The import never
 * took one; shared from another app, it was offered with "Just save it". It is
 * read by the import's own reader and by no second rule, and nothing of it is
 * written under anybody: only that it came is said, once.
 */
function notTheirs(share: SharedPayload): 'others' | 'nothing' | null {
  const found = readBrought(share.text);
  return found.kind === 'others' ? 'others' : found.kind === 'many' && found.chat && !found.notes.length ? 'nothing' : null;
}

/**
 * From the door to the person: what waits for them now, the first first. One
 * that brought nothing (its picture did not come) is said once and not kept.
 * `mine` alone, for the small window a bookmarklet opened: it is about the page
 * they are on, not about something from yesterday.
 */
export function takeSharesIn(scope: ProfileStorageScope, mine = false): WaitingShare[] {
  const came: WaitingShare[] = [], said: WaitingShare[] = [], waiting = sharesWaiting(scope);
  for (const share of sharesAtTheDoor()) {
    /* what came with an owner is that account's alone */
    if (share.account && share.account !== scope.accountId) { if (share.pictures) void letSharedPicturesGo(share.pictures); continue; }
    const refused = notTheirs(share);
    if (refused) {
      if (share.pictures) void letSharedPicturesGo(share.pictures);
      said.push({ ...share, id: crypto.randomUUID(), title: '', text: '', url: '', pictures: undefined, left: undefined, missed: refused, account: scope.accountId });
      continue;
    }
    const { text } = sharedText(share), here = { ...share, id: crypto.randomUUID() };
    if (!text && !share.account) continue;
    if (!text && !share.pictures) { said.push(here); continue; }
    const again = share.pictures ? undefined : [...waiting, ...came].find((one) => !one.pictures && sharedText(one).text === text);
    if (again) { if (mine) came.push(again); continue; }
    if (waiting.length + came.length >= SHARES_MOST) { said.push({ ...here, title: '', text: '', url: '', pictures: undefined, missed: 'unknown', account: scope.accountId }); continue; }
    came.push(here);
    /* theirs from here on: behind another share it can wait past the ten minutes that are nobody's */
    if (here.pictures) void holdSharedPictures(here.pictures, scope.profileId);
  }
  const all = [...waiting, ...came.filter((one) => !waiting.includes(one))];
  if (came.length) keepWaiting(scope, all);
  setTheDoor([]);
  void keepOnlySharedPictures(scope.profileId, all.flatMap((one) => one.pictures ?? []));
  return mine && came.some((one) => one.via === 'bookmarklet') ? came : [...all, ...said];
}
