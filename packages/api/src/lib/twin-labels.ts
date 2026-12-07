/**
 * ═══ LABELING THE HIDDEN TWINS (docs/craft/wow-moments-research.md, design
 * 2; founder, 2026-12-06: "label about 30 pairs") ═══
 *
 * The twins are found in shadow (`lib/save-twins.ts`) and nothing says one
 * until the founder has read about thirty and said, of each, whether it is
 * the same reason in them (`seen`), a reason true of anyone (`generic`), or
 * no shared reason at all (`wrong`). At least half `seen` unlocks the line;
 * fewer means the bands tighten first.
 *
 * ONE PERSON'S OWN PAIRS. Labeling means reading both saves, so the export
 * takes exactly one profile and prints only that profile's saves: the
 * founder's own account, or one whose person agreed. It never reads across
 * people, and a save the person excluded from memory is left out, as the
 * twin finder leaves it out. The verdicts come back to the weekly report as
 * counts; no save's words reach it.
 */
import { sql } from 'drizzle-orm';

import type { SeenLabel } from './seen-evaluation.js';

type Executor = { execute: (query: ReturnType<typeof sql>) => Promise<unknown> };

/** The founder's three words, typed against `SeenLabel` so the two cannot drift
    (a type-only import: `seen-evaluation` renders this file's section). */
const VERDICTS: Record<SeenLabel, true> = { seen: true, generic: true, wrong: true };

/** How many labeled pairs the founder asked to read before deciding. */
export const TWIN_LABELS_NEEDED = 30;
/** Share of `seen` among labeled pairs that unlocks the twin line. */
export const TWIN_UNLOCK_SHARE = 0.5;
/** How much of each save is printed: enough to recognise it, not a page. */
const EXCERPT_CHARS = 280;

export interface TwinPairForLabel {
  pair: string;
  savedAt: Date; twinSavedAt: Date;
  save: string; twin: string;
  saveWhy: string | null; twinWhy: string | null;
  whyRank: number; topicRank: number;
}

function rowsOf<T>(result: unknown): T[] {
  return (Array.isArray(result) ? result : (result as { rows?: T[] }).rows ?? []) as T[];
}

/** Every twin recorded for this one profile, both saves still in memory, newest first. */
export async function readTwinPairs(db: Executor, profileId: string): Promise<TwinPairForLabel[]> {
  const rows = rowsOf<{ pair: string; saved_at: Date | string; twin_saved_at: Date | string; save: string; twin: string;
    save_why: string | null; twin_why: string | null; why_rank: number; topic_rank: number }>(await db.execute(sql`
    SELECT tw.inspiration_id AS pair, a.created_at AS saved_at, b.created_at AS twin_saved_at, a.text AS save, b.text AS twin,
      ra.why AS save_why, rb.why AS twin_why, tw.why_rank, tw.topic_rank
    FROM save_twins tw
    JOIN inspirations a ON a.profile_id = tw.profile_id AND a.id = tw.inspiration_id AND a.memory_excluded_at IS NULL
    JOIN inspirations b ON b.profile_id = tw.profile_id AND b.id = tw.twin_id AND b.memory_excluded_at IS NULL
    LEFT JOIN save_reactions ra ON ra.profile_id = tw.profile_id AND ra.inspiration_id = tw.inspiration_id
    LEFT JOIN save_reactions rb ON rb.profile_id = tw.profile_id AND rb.inspiration_id = tw.twin_id
    WHERE tw.profile_id = ${profileId}::uuid
    ORDER BY tw.created_at DESC`));
  return rows.map(row => ({
    pair: row.pair, savedAt: new Date(row.saved_at), twinSavedAt: new Date(row.twin_saved_at),
    save: row.save, twin: row.twin, saveWhy: row.save_why, twinWhy: row.twin_why,
    whyRank: Number(row.why_rank), topicRank: Number(row.topic_rank),
  }));
}

/** One save as a line a spreadsheet keeps in one cell: spaces collapsed, cut at a word. */
export function excerpt(text: string): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= EXCERPT_CHARS) return flat || '(no words: a picture or a voice note)';
  const cut = flat.slice(0, EXCERPT_CHARS);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(' '), EXCERPT_CHARS - 40))}…`;
}

const quote = (cell: string) => (/[",\n\r]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell);
const DAY_MS = 24 * 60 * 60 * 1000;

/** The file the founder fills in: one row a pair, `verdict` left empty. */
export function twinLabelsCsv(pairs: readonly TwinPairForLabel[]): string {
  const head = ['pair', 'verdict', 'save', 'twin', 'days_apart', 'save_why', 'twin_why'];
  const body = pairs.map(row => [
    row.pair, '', excerpt(row.save), excerpt(row.twin),
    String(Math.round(Math.abs(row.savedAt.getTime() - row.twinSavedAt.getTime()) / DAY_MS)),
    row.saveWhy ?? '', row.twinWhy ?? '',
  ].map(quote).join(','));
  return `${[head.join(','), ...body].join('\n')}\n`;
}

/** A CSV reader that keeps quoted commas, quotes and line breaks inside their cell. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(cells => cells.some(c => c.trim()));
}

export interface TwinLabelVerdict {
  labeled: number; seen: number; generic: number; wrong: number; unreadable: number;
  decision: 'unlock' | 'tighten' | 'keep labeling';
}

/** Read the filled file back: counts, and what they decide. */
export function twinLabelVerdict(csv: string): TwinLabelVerdict {
  const [head, ...rows] = parseCsv(csv);
  const at = head?.map(cell => cell.trim().toLowerCase()).indexOf('verdict') ?? -1;
  if (at < 0) throw new Error('the twin labels file has no verdict column');
  const counts: Record<SeenLabel, number> = { seen: 0, generic: 0, wrong: 0 };
  let unreadable = 0;
  for (const row of rows) {
    const verdict = (row[at] ?? '').trim().toLowerCase();
    if (!verdict) continue;
    if (Object.hasOwn(VERDICTS, verdict)) counts[verdict as SeenLabel] += 1;
    else unreadable += 1;
  }
  const labeled = counts.seen + counts.generic + counts.wrong;
  const decision = labeled < TWIN_LABELS_NEEDED ? 'keep labeling'
    : counts.seen / labeled >= TWIN_UNLOCK_SHARE ? 'unlock' : 'tighten';
  return { labeled, ...counts, unreadable, decision };
}

/** The verdict as the weekly report's section: counts only. */
export function renderTwinLabels(verdict: TwinLabelVerdict): string[] {
  const share = verdict.labeled ? Math.round((verdict.seen / verdict.labeled) * 100) : 0;
  const says = verdict.decision === 'unlock'
    ? `At least half are the same reason in you: the twin line may be built.`
    : verdict.decision === 'tighten'
      ? `Fewer than half are the same reason in you: tighten the bands (TWIN.whyRank up, TWIN.topicRankMax down) and label again before any is said.`
      : `Keep labeling: ${verdict.labeled} of the ${TWIN_LABELS_NEEDED} asked for.`;
  return ['', '## Hidden twins, your labels', '',
    `Labeled ${verdict.labeled}: seen ${verdict.seen} (${share}%), generic ${verdict.generic}, wrong ${verdict.wrong}.${verdict.unreadable ? ` ${verdict.unreadable} verdicts were not seen, generic or wrong and were not counted.` : ''}`,
    says];
}
