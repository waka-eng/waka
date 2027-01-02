/**
 * EVERY PAGE HOME OPENS THAT IS NOT ON ITS FIRST SCREEN, each a file of its
 * own (`LatePiece`). A page imported straight into `Home.tsx` comes before the
 * first line again; `test/late-piece.test.tsx` holds that none is.
 */
import { useEffect, useState } from 'react';
import { latePiece } from './LatePiece';

/** Writing comes first: it is the press that must never be late. Leaving one that never came is leaving
    with the words kept as a draft (`onClose`): the question `onBack` asks is drawn by the page itself. */
export const InspirationComposer = latePiece(() => import('./InspirationComposer').then(m => m.InspirationComposer), { name: 'the save page', leave: p => p.onClose });
export const ConversationPanel = latePiece(() => import('./ConversationPanel').then(m => m.ConversationPanel), { name: 'the chat', leave: p => p.onClose, place: 'inside' });
export const SavesOverlay = latePiece(() => import('./SavesOverlay').then(m => m.SavesOverlay), { name: 'the list', leave: p => p.onBack });
export const LinePage = latePiece(() => import('./LinePage').then(m => m.LinePage), { name: 'the line', leave: p => p.onBack });
export const SomebodyThere = latePiece(() => import('./SomebodyThere').then(m => m.SomebodyThere), { name: 'where somebody answers', leave: p => p.onBack });
/** The way to somebody, on a page of home's and beside a field in it. Brought with the page it opens: there may be no network when it is needed. */
export const HelpHere = latePiece(() => import('./HelpHere').then(m => m.HelpHere), { name: 'the way to somebody', place: 'inside' });
export const PastThoughts = latePiece(() => import('./PastThoughts').then(m => m.PastThoughts), { name: 'what was on their mind', leave: p => p.onBack });
/** Home keeps Principles standing until its creature has walked home. With no page there is no walk, so it is over. */
export const PrinciplesOverlay = latePiece(() => import('./PrinciplesOverlay').then(m => m.PrinciplesOverlay), { name: 'principles', leave: p => p.onClose,
  absent: p => { if (p.crossing?.going === 'out') p.onCrossed?.(p.crossing); } });
export const ConversationsOverlay = latePiece(() => import('./ConversationsOverlay').then(m => m.ConversationsOverlay), { name: 'past chats', leave: p => p.onBack });
export const SettingsPanel = latePiece(() => import('./SettingsPanel').then(m => m.SettingsPanel), { name: 'settings', leave: p => p.onClose, place: 'inside' });
export const InspirationAttachments = latePiece(() => import('./InspirationAttachments').then(m => m.InspirationAttachments), { name: 'the attachments', place: 'inside' });
export const ShareSheet = latePiece(() => import('./ShareSheet').then(m => m.ShareSheet), { name: 'the share card', leave: p => p.onClose });
export const HomePicture = latePiece(() => import('./HomePicture').then(m => m.HomePicture), { name: 'the picture of home', leave: p => p.onClose });
export const ThenNowShare = latePiece(() => import('./ThenNowShare').then(m => m.ThenNowShare), { name: 'then and now', leave: p => p.onClose });
export const PairShare = latePiece(() => import('./PairShare').then(m => m.PairShare), { name: 'the pair card', leave: p => p.onClose });
export const PrincipleShare = latePiece(() => import('./PrincipleShare').then(m => m.PrincipleShare), { name: 'the principle card', leave: p => p.onClose });

/** Why a sentence picked from their day is not one: a page that is opened, never home's first screen. */
export const HarvestReasons = latePiece(() => import('./HarvestReasons').then(m => m.HarvestReasons), { name: 'why not', place: 'inside' });

/** A talk with people, and the list of them: asked for only once one is opened. */
export const PeopleTalk = latePiece(() => import('./people/PeopleTalk').then(m => m.PeopleTalk), { name: 'the talk', leave: p => p.onClose });
export const PeopleList = latePiece(() => import('./people/PeopleList').then(m => m.PeopleList), { name: 'talks with people', place: 'inside' });
export const BringNotes = latePiece(() => import('./BringNotes').then(m => m.BringNotes), { name: 'bringing notes', leave: p => p.onBack });
export const InspirationSearch = latePiece(() => import('./InspirationSearch').then(m => m.InspirationSearch), { name: 'searching saves', leave: p => p.onClose });
/** Somebody at the door, or WAKA's offer to look for somebody: brought only when the server says there is one.
    Until it is here, and if it never comes, home says what it would have said. */
const loadVisits = { visit: () => import('./IntroductionVisit'), people: () => import('./people/PeopleDoor') };
type Visits = { [K in keyof typeof loadVisits]?: Awaited<ReturnType<(typeof loadVisits)[K]>> };
export function useVisits(which: keyof typeof loadVisits | null): Visits {
  const [here, setHere] = useState<Visits>({});
  useEffect(() => {
    let live = true;
    if (which) void loadVisits[which]().then(piece => { if (live) setHere(was => ({ ...was, [which]: piece })); }, () => undefined);
    return () => { live = false; };
  }, [which]);
  return here;
}

/** WAKA's hands (`lib/give-to-waka`): nothing is given before home stands. Until they are here a save is only said. */
export const wakaHands: { current: typeof import('../lib/give-to-waka') | null } = { current: null };
export const bringHands = () => import('../lib/give-to-waka').then(hands => wakaHands.current = hands);

/** In the order they are asked for: what is pressed most, first. */
const PIECES = [SomebodyThere, HelpHere, InspirationComposer, ConversationPanel, SavesOverlay, LinePage, PrinciplesOverlay, SettingsPanel, ConversationsOverlay, InspirationAttachments, HomePicture, ShareSheet, PairShare, ThenNowShare, PrincipleShare, PastThoughts, HarvestReasons, BringNotes, InspirationSearch];

/** Bring every one, quietly. A failure is nobody's news until a page is pressed, except that a phone
    whose network was gone asks again when it is back. Resolves when all have settled. */
export async function bringAll(pieces: ReadonlyArray<{ bring: () => Promise<void> }>): Promise<void> {
  const came = await Promise.allSettled(pieces.map(piece => piece.bring()));
  if (navigator.onLine === false && came.some(one => one.status === 'rejected')) {
    window.addEventListener('online', () => { void bringAll(pieces); }, { once: true });
  }
}
export const fetchLatePieces = (): Promise<void> => bringAll(PIECES);

/** The save page as soon as home stands, ahead of the rest: an iPhone raises its keyboard only for a
    field that is there in the press itself. The others after home has painted and the phone has a
    moment. Returns the way to call those off. */
export function fetchLatePiecesWhenQuiet(): () => void {
  void InspirationComposer.bring().catch(() => undefined);
  void bringHands().catch(() => undefined);
  if (typeof window.requestIdleCallback === 'function') {
    const idle = window.requestIdleCallback(() => { void fetchLatePieces(); }, { timeout: 1500 });
    return () => window.cancelIdleCallback(idle);
  }
  const later = setTimeout(() => { void fetchLatePieces(); }, 300);
  return () => clearTimeout(later);
}
