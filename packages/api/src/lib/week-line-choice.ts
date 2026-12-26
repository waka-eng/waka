/**
 * WHICH LINE THE WEEK SAYS (goal `the-week-comes-home`, 2026-12-25). The
 * writer looks from several angles and offers up to three lines; code keeps
 * one. First what may be said at all: it rests on two saves or more, says no
 * single save over again, and names nothing no save holds. Then what is most
 * the student's: the line whose words show in the most separate places (each
 * talk is one, their own time is one), because a talk's words stay at that
 * talk; then the least obvious, the one whose saves share the fewest words.
 * A place where the line only echoes the talk's own title is not counted.
 */
import type { HunchInput } from './model-provider.js';
import { inventedSpecifics, restatesOneSave, saveShares } from './wow-judge.js';

export interface WeekLine { hunch: string; inspirationIds: string[]; links: Array<{ inspirationId: string; words: string }> }

const fold = (text: string) => text.normalize('NFKC').toLocaleLowerCase().replace(/\s+/g, ' ').trim();

/** The save's own words, without the labels and the date it is rendered with. */
const unlabelled = (material: string) => material.replace(/^saved \d{4}-\d{2}-\d{2}[^\n]*$/gmu, '').replace(/^[a-z ]{3,20}: /gmu, '').trim();

export function chooseWeekLine(lines: readonly WeekLine[], saves: HunchInput['saves']): WeekLine | null {
  const byId = new Map(saves.map((save) => [save.id, save]));
  const ranked = lines.flatMap((line) => {
    const cited = line.inspirationIds.flatMap((id) => byId.has(id) ? [byId.get(id)!] : []);
    if (cited.length < 2) return [];
    const words = cited.map((save) => ({ ref: save.id, words: unlabelled(save.material ?? save.text) }));
    if (restatesOneSave(line.hunch, words) || inventedSpecifics(line.hunch, words).length) return [];
    const places = new Set(line.links.flatMap((link) => {
      const save = byId.get(link.inspirationId);
      return save && !(save.talk && fold(save.talk).includes(fold(link.words))) ? [save.talk ?? ''] : [];
    }));
    if (!places.size) return [];
    const obvious = Math.max(...words.flatMap((one, at) => words.slice(at + 1).map((other) => saveShares(one.words, [other])[0]!.share)));
    return [{ line, places: places.size, obvious }];
  });
  return ranked.sort((a, b) => b.places - a.places || a.obvious - b.obvious)[0]?.line ?? null;
}
