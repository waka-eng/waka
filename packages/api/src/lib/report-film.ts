/**
 * THE FILM OF THEIR SEASON, AS WORDS (docs/goals/a-report-about-me.md, "The
 * film"): up to six short lines of theirs that go by like the credits, and the
 * one thing that has not happened yet, which WAKA writes at the end. Pure: no
 * model, no database, and nothing about how it looks.
 *
 * NOBODY PRESSED THESE ONES, so a line is here only when nothing in it needs
 * asking about: the rules of a page (`lineIssue`), and nothing low, sworn, or
 * about somebody they are sore at. "ㅋㅋ 배고파" is as welcome as a fine one.
 */
import type { FilmCredit, ReportFilm, ReportSeason } from '../../../web/src/lib/report-parts.js';
import { anybodys, DANGLES, hangulOf, keyOf, lastScene, lately, likelySlip, lineIssue, ownPieces, photoOf, POINTS, type Cut, type Held, type ReportSave } from './report-pages.js';
import { BLEAK, isChore, phraseKind, plainLine, type PhraseKind } from './report-phrases.js';
import { letters } from './shared-words.js';
import { readingWords } from './top-of-mind-quality.js';

export const FILM_CREDITS = 6;
/** Of one kind, while there is another to show. Of the unheaded kind, ever. */
const OF_A_KIND = 3, UNHEADED = 2;
/** The unheaded stand first: under a heading they would read as part of it. */
const ORDER: readonly PhraseKind[] = [null, 'place', 'said'];

type Candidate = Cut & { kind: PhraseKind; size: number; rank: number; at: number };
function candidates(saves: readonly ReportSave[], held: Held, not: Cut | null): Candidate[] {
  const byId = new Map(saves.map(save => [save.id, save])), out: Candidate[] = [];
  /* Near nine letters reads best going by. A place says most in fewest words, and a photo of its own helps it. */
  for (const save of saves) {
    if (save.id === not?.from || ownPieces(save).some(piece => BLEAK.test(piece))) continue;
    for (const piece of ownPieces(save)) for (const part of piece.split(/[\n.!?。！？…]+|(?<=\S)[,;:]\s+|\s+[-–—]\s+/u)) {
      const text = part.replace(/^[\s"'“‘(~^]+|[\s"'”’)~ㅋㅎㅠㅜ^]+$/gu, '').replace(/\s+/gu, ' '), plain = plainLine(text), kind = phraseKind(text);
      const size = hangulOf(text) || letters(text) / 2;
      if (size < 2 || size > 18 || DANGLES.test(plain) || POINTS.test(plain) || lineIssue({ text, from: save.id }, 'name', byId, held)) continue;
      /* With no heading to say what it is, it has to be worth reading by itself. */
      if (!kind && (size < 4 || !plain.includes(' ') || isChore(plain) || !readingWords(plain).some(word => !anybodys(word)))) continue;
      out.push({ text, from: save.id, kind, size, at: save.savedAt.getTime(), rank: Math.abs(size - 9) - (photoOf(save) ? 3 : 0) + (likelySlip(text) ? 20 : 0) + (kind === 'place' ? -3 : kind ? 0 : 6) });
    }
  }
  return out.sort((a, b) => a.rank - b.rank || b.at - a.at || a.text.localeCompare(b.text));
}

/** `shown`: the person's own words over a line, where they put it right. */
export function filmOf(saves: readonly ReportSave[], { season, handed = [], refused = [], shown = () => null }: {
  season: ReportSeason; /** Inspirations they handed WAKA to hold, best first. */ handed?: readonly string[]; refused?: readonly string[]; shown?: (cut: Cut) => string | null;
}): ReportFilm {
  const held: Held = { refused: new Set(refused.map(keyOf)) }, scene = lastScene(saves, { handed, held });
  const late = candidates(lately(saves), held, scene), all = late.length >= 4 ? late : candidates(saves, held, scene);
  const picked: Candidate[] = [], of = (kind: PhraseKind) => picked.filter(one => one.kind === kind).length;
  const says = (one: Cut) => keyOf(plainLine(one.text));
  const pick = (most: number, onePerSave: boolean) => { for (const one of all) {
    if (picked.length >= FILM_CREDITS) return;
    if (of(one.kind) >= (one.kind ? most : UNHEADED) || (onePerSave && picked.some(had => had.from === one.from))) continue;
    if (picked.some(had => says(had).includes(says(one)) || says(one).includes(says(had)))) continue;
    picked.push(one);
  } };
  pick(OF_A_KIND, true); pick(FILM_CREDITS, true); pick(FILM_CREDITS, false);
  const hung = new Set<string>(), byId = new Map(saves.map(save => [save.id, save]));
  const credits = ORDER.flatMap(kind => picked.filter(one => one.kind === kind).sort((a, b) => a.size - b.size || a.at - b.at)).map((one): FilmCredit => {
    const own = photoOf(byId.get(one.from)), photo = own && !hung.has(own) ? own : null;
    if (photo) hung.add(photo);
    return { words: shown(one) ?? one.text, kind: one.kind, photo };
  });
  return { season, credits, scene: scene ? shown(scene) ?? scene.text : null };
}
