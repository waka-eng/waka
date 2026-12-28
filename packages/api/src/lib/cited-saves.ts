/**
 * THE SAVES UNDER A LINE (goal `the-week-comes-home`): what a line about a
 * student rests on, shown beneath it as they kept it, with the talk each was
 * saved in. That a thread runs through three talks is the point of the line,
 * so the talks are part of its evidence. Only ever the student's own saves,
 * shown only to them.
 */
import type { getDb } from './db.js';
import { loadSaveMaterials } from './save-material.js';
import { shownExcerpt } from './save-reaction-material.js';
import { saveTalks } from './save-talks.js';

type Db = ReturnType<typeof getDb>;

export interface CitedSave { id: string; text: string; talk: string | null }

/** The saves a line rests on, as they are shown under it: a photo or a link
    by what was read off it. One since deleted is not shown. */
export async function citedSaves(db: Pick<Db, 'select'>, profileId: string, groupId: string, ids: string[], from?: { placed: boolean }): Promise<CitedSave[]> {
  const materials = await loadSaveMaterials(db, profileId, ids);
  const saves = ids.flatMap((id) => materials.has(id) ? [materials.get(id)!] : []);
  const talks = await saveTalks(db, profileId, groupId, saves, from);
  return saves.flatMap((save) => { const text = shownExcerpt(save); return text ? [{ id: save.id, text, talk: talks.get(save.id) ?? null }] : []; });
}
