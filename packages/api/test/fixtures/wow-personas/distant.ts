/**
 * The eval personas as the distant-pairs selector sees them, and how many of
 * their hidden truths its groups point at. Test-only.
 *
 * A persona has no signals, so every save is put behind one shared signal:
 * one cluster carries no distance information and the selector then measures
 * context from words alone (the harder case; production adds signals,
 * categories and vectors). Hooks come only from the person's own words, as in
 * production: typed text, onboarding answers (not the question), a link's
 * comment (not its page), a voice transcript, and a screenshot's transcribed
 * words at the weaker weight (never its scene).
 */
import type { DistantGroup, DistantSave } from '../../../src/lib/distant-pairs.js';
import type { Persona, PersonaSave, PersonaTruth } from './types.js';

export function personaDistantSaves(persona: Persona): DistantSave[] {
  return persona.saves.map((save: PersonaSave, index) => {
    const texts: string[] = [];
    const seen: string[] = [];
    switch (save.kind) {
      case 'note': case 'onboarding': texts.push(save.text); break;
      case 'screenshot': if (save.text) texts.push(save.text); seen.push(save.words); break;
      case 'link': if (save.text) texts.push(save.text); break;
      case 'voice': if (save.text) texts.push(save.text); texts.push(save.transcript); break;
    }
    return { id: `${persona.id}-${String(index).padStart(2, '0')}`, createdAt: new Date(save.at), category: null, texts, seen, signalIds: ['persona'] };
  });
}

const fold = (value: string) => value.normalize('NFC').toLowerCase();
/** Whole-word for Latin markers (inflections allowed), substring for Korean. */
function mentions(text: string, marker: string): boolean {
  const m = fold(marker), t = fold(text);
  if (/[가-힣]/u.test(m)) return t.includes(m);
  return new RegExp(`(^|[^\\p{L}])${m.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}`, 'u').test(t);
}

/**
 * A group points at a truth when at least two of its saves each carry one of
 * the truth's markers, or its hook is one of them. Deliberately strict: a
 * group "finds" a truth only when the saves it puts side by side are the
 * ones that truth is about.
 */
export function truthsSurfaced(persona: Persona, groups: readonly DistantGroup[]): PersonaTruth[] {
  const saves = new Map(personaDistantSaves(persona).map(row => [row.id, [...row.texts, ...(row.seen ?? [])].join('\n')]));
  return persona.truths.filter(truth => groups.some(group => {
    const bare = (value: string) => fold(value).replace(/[^\p{L}\p{N}\s]/gu, '').replace(/\s+/gu, ' ').trim();
    if (truth.markers.some(marker => bare(marker).length >= 3 && bare(group.hook.value).includes(bare(marker)))) return true;
    return group.saveIds.filter(id => truth.markers.some(marker => mentions(saves.get(id) ?? '', marker))).length >= 2;
  }));
}
