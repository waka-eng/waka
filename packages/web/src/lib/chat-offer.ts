/**
 * ═══ A LINE OFFERS A CHAT ONLY IF THE CHAT CAN OPEN ON IT (founder, 2026-12-27)
 *
 * "아직 연결되지 않은게 있다고 대화 유도해놓고 이따구면 좀...ㅎ" Home said "a few
 * things you saved don't fit yet" with "Chat about this" under it, and the
 * press opened an empty page with one grey line: "The opening changed or is
 * no longer available."
 *
 * WHY. Every line the creature said got that control, and the press sent
 * the SENTENCE to the server as what the chat is about. The server opens a
 * chat only on something stored: a top of mind line, a principle, a save,
 * a short list of its own status sentences, or the day's activity sentence
 * rebuilt word for word (`conversation-opening.ts`, `prepareConversationOpening`).
 * A line home makes up locally (the frontier, "last week is still on your
 * mind", the offer to chat) is none of those, and the activity sentence is
 * reworded for Korean on the way to the bubble, so in Korean every one of
 * them was refused.
 *
 * THE RULE, in one place. What a line can open on is decided from what the
 * data holds, before the control is drawn:
 *   - a line about saves opens on ONE OF THOSE SAVES, and WAKA asks one
 *     question about it (the same path as "Chat about this" after a save);
 *   - the creature's own offer to chat opens a new chat, with nothing said
 *     for it;
 *   - a line that is a status, an apology or a date offers no chat at all.
 * Never the sentence itself: a sentence is not a stored thing.
 */
import { FIELD_FRONTIER_DAYS } from './aliveness';
import type { MessageKey } from './locales';

export type ChatOffer =
  /** Opens on this save of the person's own. */
  | { kind: 'save'; id: string }
  /** Opens a new chat; the person, or a starter, begins it. */
  | { kind: 'open' }
  | null;

/** What home knows about the line in the bubble. */
export type SaidLine =
  /** One of home's own lines, by its catalogue key. */
  | { from: 'home'; key: MessageKey }
  /** The day's activity, as the server told it. */
  | { from: 'activity' }
  /** The creature's offer to chat, or nothing said at all. */
  | { from: 'offer' }
  /** A status, a trouble, or anything else. */
  | { from: 'other' };

export interface OfferSave { id: string; preview: string; capturedMs: number }

const DAY = 86_400_000;
const FRONTIER: ReadonlySet<string> = new Set(['worldSayFrontier1', 'worldSayFrontier2']);
const LATELY: ReadonlySet<string> = new Set(['worldSayWarm1', 'worldSayWarm2']);
const worded = (save: OfferSave) => save.preview.trim().length > 0;
const newest = (saves: readonly OfferSave[]) => [...saves].sort((a, b) => b.capturedMs - a.capturedMs || a.id.localeCompare(b.id))[0] ?? null;

export function chatOfferFor(said: SaidLine, saves: readonly OfferSave[], options: { now: number;
  /** Saves a line of the reading already rests on: those are connected. */
  cited?: ReadonlySet<string> }): ChatOffer {
  if (said.from === 'offer') return { kind: 'open' };
  if (said.from === 'other') return null;
  const own = saves.filter(worded);
  if (said.from === 'activity') { const save = newest(own); return save ? { kind: 'save', id: save.id } : null; }
  if (FRONTIER.has(said.key)) {
    /* The field's own rule for a frontier (`space/inspiration/field.ts`):
       old enough to have been read, and cited by nothing. */
    const save = newest(own.filter(row => options.now - row.capturedMs > FIELD_FRONTIER_DAYS * DAY && !options.cited?.has(row.id)));
    return save ? { kind: 'save', id: save.id } : null;
  }
  if (LATELY.has(said.key)) {
    /* "Last week is still on your mind": a save from the last two weeks. */
    const save = newest(own.filter(row => options.now - row.capturedMs <= 14 * DAY));
    return save ? { kind: 'save', id: save.id } : null;
  }
  return null;
}

/** What the chat is asked to open on for a save: the save's own words as they
 * stand now, and its id. The server binds only to those exact words. */
export function selectionForSave(save: { id: string; text: string }, locale: 'en-US' | 'ko-KR') {
  const text = save.text.trim();
  return text ? { locale, text, source: { kind: 'inspiration' as const, id: save.id } } : null;
}
