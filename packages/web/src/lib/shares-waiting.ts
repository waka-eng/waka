/**
 * WHAT WAS SHARED STAYS UNTIL IT IS SAVED OR PUT AWAY (2026-12-29). Home took a
 * share out of the tab's storage as it drew it: a reload, a phone that closed
 * the page, or a second share before a press, and the first was gone, with
 * nothing to say it had been there.
 *
 * TWO PLACES, ONE AFTER THE OTHER.
 *   1. At the door (`SHARED_KEY`, this tab's own storage) while nobody is known:
 *      through sign-in and onboarding, for ten minutes (`ShareArrival`).
 *   2. Then under the person whose home it reached (`sharedIn`), on the device,
 *      with no time to it. Its pictures stay where they lay
 *      (`shared-pictures`), marked as that person's.
 * They are offered one at a time, the first first. Signing out and deleting
 * the account take all of it (`draft-eviction`).
 *
 * BOUNDED: any page on the web can open `/share` with words of its choosing.
 * Past what may wait, a new one is said not to have come; none is pushed out.
 */
import { aiChatText } from './ai-chat-share';
import { readBrought } from './many-notes';
import { readProfileText, writeProfileText, type ProfileStorageScope } from './profile-storage';
import { holdSharedPictures, keepOnlySharedPictures, letSharedPicturesGo, SHARED_MAX_AGE_MS } from './shared-pictures';

/** Where a share waits at the door, for the home to pick it up. */
export const SHARED_KEY = 'waka:shared';
/** This many may wait for one person. */
export const SHARES_MOST = 20;

export interface SharedPayload {
  title: string; text: string; url: string; via: 'share' | 'bookmarklet'; at: number;
  /** Where its pictures wait (`lib/shared-pictures`), and whose they are. */
  pictures?: string; account?: string;
  /** Some were not taken: over the size one may have, or more than one save holds. */
  left?: 'large' | 'many';
  /** What was shared did not come: no worker, or no space on the device; or it is
      a chat with somebody else's words in it (`others`), or one with nothing said in it. */
  missed?: 'full' | 'unknown' | 'others' | 'nothing';
}
export interface WaitingShare extends SharedPayload { id: string }

/** What is kept: the words, then the address — said once each. */
export function sharedText(payload: Pick<SharedPayload, 'title' | 'text' | 'url'>): { text: string; url: string | null } {
  const url = /^https?:\/\//i.test(payload.url.trim()) ? payload.url.trim() : null;
  /* Android puts the page's address in `text` when the app has no `url`. */
  const textUrl = !url && /^https?:\/\/\S+$/i.test(payload.text.trim()) ? payload.text.trim() : null;
  const link = url ?? textUrl;
  const shared = textUrl ? '' : payload.text.trim();
  /* A chat out of an AI app: the AI's lines arrive as quotes, never as the person's words. */
  const words = (aiChatText(shared) ?? shared) || (link ? payload.title.trim() : '');
  const lines = [words, link].filter((line): line is string => Boolean(line));
  return { text: [...new Set(lines)].join('\n'), url: link };
}

/* ── at the door ─────────────────────────────────────────────────────── */

/** What waits at the door and is not old. A tab open since before there could be two holds one by itself. */
export function sharesAtTheDoor(): SharedPayload[] {
  try {
    const held = JSON.parse(sessionStorage.getItem(SHARED_KEY) ?? '[]') as SharedPayload | SharedPayload[];
    return (Array.isArray(held) ? held : [held]).filter((one) => one && typeof one.at === 'number' && Date.now() - one.at <= SHARED_MAX_AGE_MS);
  } catch { return []; }
}
function setTheDoor(shares: SharedPayload[]): void {
  try { if (shares.length) sessionStorage.setItem(SHARED_KEY, JSON.stringify(shares)); else sessionStorage.removeItem(SHARED_KEY); } catch { /* it simply was not carried */ }
}
export function leaveAtTheDoor(share: SharedPayload): void { setTheDoor([...sharesAtTheDoor(), share].slice(-SHARES_MOST)); }

/**
 * WHAT `/share` IS TOLD, PUT DOWN AT THE DOOR for the home to pick up: from the
 * address, or from the app's own folder when several came. A picture is never put
 * down for nobody: signed out it goes, the words stay, and `true` says to ask for
 * it once more after signing in.
 */
export function bringToTheDoor(params: URLSearchParams, account: string | null): boolean {
  const pictures = params.get('in'), left = params.get('left'), missed = params.get('missed');
  const needsOwner = Boolean(pictures || left || missed);
  const payload: SharedPayload = {
    title: (params.get('title') ?? '').slice(0, 2000),
    text: (params.get('text') ?? '').slice(0, 20000),
    url: (params.get('url') ?? '').slice(0, 4000),
    via: params.get('via') === 'bookmarklet' ? 'bookmarklet' : 'share',
    at: Date.now(),
    ...(needsOwner && account ? {
      account,
      ...(pictures ? { pictures } : {}),
      ...(left === 'large' || left === 'many' ? { left } : {}),
      ...(missed ? { missed: missed === 'full' ? 'full' as const : 'unknown' as const } : {}),
    } : {}),
  };
  if (sharedText(payload).text || payload.account) leaveAtTheDoor(payload);
  if (!needsOwner || account) return false;
  if (pictures) void letSharedPicturesGo(pictures);
  return true;
}

/**
 * A SHARE STILL WAITING WHILE ONBOARDING RUNS. Onboarding can outlast the
 * ten minutes a share waits at the door, and it was meant for the person who
 * is about to reach home. So onboarding takes it up while it is fresh and puts
 * it back, freshly stamped, as it hands over to home.
 */
export function renewShares(shares: SharedPayload[]): void { setTheDoor(shares.map((one) => ({ ...one, at: Date.now() }))); }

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

/* ── under the person ────────────────────────────────────────────────── */

export function sharesWaiting(scope: ProfileStorageScope): WaitingShare[] {
  try {
    const held = JSON.parse(readProfileText(scope, 'sharedIn') || '[]') as WaitingShare[];
    return Array.isArray(held) ? held.filter((one) => one && typeof one.id === 'string') : [];
  } catch { return []; }
}
const write = (scope: ProfileStorageScope, shares: WaitingShare[]) => writeProfileText(scope, 'sharedIn', shares.length ? JSON.stringify(shares) : '');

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
  if (came.length) write(scope, all);
  setTheDoor([]);
  void keepOnlySharedPictures(scope.profileId, all.flatMap((one) => one.pictures ?? []));
  return mine && came.some((one) => one.via === 'bookmarklet') ? came : [...all, ...said];
}

/** Saved, or put away. */
export function shareIsDone(scope: ProfileStorageScope, share: Pick<WaitingShare, 'id' | 'pictures'>): void {
  const waiting = sharesWaiting(scope), left = waiting.filter((one) => one.id !== share.id);
  if (left.length !== waiting.length) write(scope, left);
  if (share.pictures) void letSharedPicturesGo(share.pictures);
}
