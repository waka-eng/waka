/**
 * One persona through the CURRENT production path, on a disposable schema.
 *
 * Exactly what a person's saves go through, minus HTTP and the queue's
 * scheduling: each save is written with its date and its attachment text
 * (image words, page excerpt, transcript) already enriched, then
 * `deriveSignalsForInspiration` runs on it at that date. After the first three
 * saves the hunch writer runs (it only writes while no reading is live, which
 * is when a person would see one). After the last save one manual
 * `refreshTopOfMindForProfile` writes the reading, through the candidate
 * harness whenever the provider has `judgeTopOfMindCandidates`. Nothing here re-implements
 * selection, matching or publication: those are the code under test.
 *
 * The one deliberate difference from production: the embedding client is
 * injected. A new profile is not enrolled in the live embedding space, and
 * production's `createEmbeddingClient` refuses it (`compatibility_held`), so
 * derivation never runs for that person at all. That is Phase 1 of the goal.
 * The eval measures what derivation WOULD produce once it runs.
 */
import type { TestDatabase } from '../../packages/api/test/helpers/db.js';
import type { Persona, PersonaSave } from '../../packages/api/test/fixtures/wow-personas/index.js';
import { saveWords } from '../../packages/api/test/fixtures/wow-personas/index.js';
import type { ModelProvider } from '../../packages/api/src/lib/model-provider.js';
import type { JudgedReading, JudgedSave, ReadingJudgeInput } from '../../packages/api/src/lib/wow-judge.js';
import { deriveSignalsForInspiration } from '../../packages/api/src/lib/signal-derivation.js';

/** Mirrors the background queue's default max_attempts for derive_signals. */
const DERIVATION_ATTEMPTS = 3;
import { refreshTopOfMindForProfile } from '../../packages/api/src/lib/top-of-mind-synthesis.js';
import { readCurrentHunch, writeHunchForProfile } from '../../packages/api/src/lib/hunches.js';
import { writeSaveReaction } from '../../packages/api/src/lib/save-reactions.js';

type EmbeddingClient = { readonly model: string; readonly dimensions?: number; embed(input: string): Promise<number[]> };

export interface PipelineResult {
  readings: ReadingJudgeInput[];
  notes: string[];
  signals: Array<{ statement: string; status: string; evidence: number }>;
}

/** How many saves the hunch is written after: onboarding's answers. */
export const HUNCH_AFTER_SAVES = 3;

export function buildPersonaJudgeInput(
  persona: Pick<Persona, 'locale' | 'truths' | 'phrases'>,
  reading: JudgedReading,
  saves: JudgedSave[],
): ReadingJudgeInput {
  let phrases = persona.phrases;
  if (reading.path === 'hunch') {
    const availableWords = saves.map(save => save.words.normalize('NFKC').toLowerCase());
    phrases = phrases.filter(phrase => {
      const normalized = phrase.normalize('NFKC').toLowerCase();
      return availableWords.some(words => words.includes(normalized));
    });
  }
  return { locale: persona.locale, saves, reading, truths: persona.truths, phrases };
}

const INSPIRATION_KIND: Record<PersonaSave['kind'], string> = {
  note: 'note', onboarding: 'note', screenshot: 'image', link: 'link', voice: 'audio',
};

export function errorLine(error: unknown): string {
  const text = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  // Never let a key or connection string ride out in a message.
  return text.replace(/(?:sk|or)-[A-Za-z0-9_-]{8,}/gu, '[redacted]').replace(/postgres(?:ql)?:\/\/\S+/gu, '[redacted]').slice(0, 300);
}

/** The refresh's why-it-surfaced record as one report line: the winning
 * angle, what it beat, the criteria it won on, the saves it rests on. Built
 * from angles, scores and ids only; the record carries no wording. */
export function surfacedNote(value: unknown, refById: ReadonlyMap<string, string>): string | null {
  const record = value as { angle?: string | null; revised?: boolean; scores?: Record<string, number> | null;
    beat?: Array<{ scores: Record<string, number> }>; saveIds?: string[] } | null | undefined;
  if (!record) return null;
  const beat = record.beat ?? [];
  const best = (criterion: string) => Math.max(...beat.map(row => row.scores[criterion] ?? 0));
  const won = record.scores && beat.length ? Object.keys(record.scores).filter(criterion => record.scores![criterion]! > best(criterion)) : [];
  const refs = (record.saveIds ?? []).map(id => refById.get(id) ?? '?');
  return `why it surfaced: ${record.angle ?? 'single write'}${record.revised ? ' (revised)' : ''}, beat ${beat.length}`
    + `${won.length ? `, won on ${won.join(', ')}` : ''}, rests on ${refs.length ? refs.join(', ') : 'no saves'}`;
}

async function insertSave(t: TestDatabase, profileId: string, save: PersonaSave): Promise<string> {
  const text = save.kind === 'note' || save.kind === 'onboarding' ? save.text : save.text ?? '';
  const prompt = save.kind === 'onboarding' ? save.question : null;
  const [row] = await t.sql`
    INSERT INTO inspirations (profile_id, text, prompt, kind, created_at, updated_at)
    VALUES (${profileId}, ${text}, ${prompt}, ${INSPIRATION_KIND[save.kind]}, ${save.at}::timestamptz, ${save.at}::timestamptz)
    RETURNING id`;
  const id = row!.id as string;
  if (save.kind === 'screenshot') {
    await t.sql`
      INSERT INTO attachments (profile_id, inspiration_id, type, url, name, content_type, enrichment_status, enrichment_kind, enrichment_text, enrichment_updated_at, created_at)
      VALUES (${profileId}, ${id}, 'image', ${`https://attachments.invalid/${save.name ?? 'image.png'}`}, ${save.name ?? 'image.png'}, 'image/png',
        'ready', 'image_description', ${`Words: ${save.words}\nImage: ${save.scene}`}, ${save.at}::timestamptz, ${save.at}::timestamptz)`;
  } else if (save.kind === 'link') {
    const hostname = new URL(save.url).hostname;
    await t.sql`
      INSERT INTO attachments (profile_id, inspiration_id, type, url, final_url, hostname, title, enrichment_status, enrichment_kind, enrichment_text, enrichment_updated_at, created_at)
      VALUES (${profileId}, ${id}, 'link', ${save.url}, ${save.url}, ${hostname}, ${save.title},
        'ready', 'page_body', ${`${save.title}\n\n${save.excerpt}`}, ${save.at}::timestamptz, ${save.at}::timestamptz)`;
  } else if (save.kind === 'voice') {
    await t.sql`
      INSERT INTO attachments (profile_id, inspiration_id, type, url, name, content_type, enrichment_status, enrichment_kind, enrichment_text, enrichment_updated_at, created_at)
      VALUES (${profileId}, ${id}, 'audio', 'https://attachments.invalid/voice.webm', 'voice.webm', 'audio/webm',
        'ready', 'audio_transcription', ${save.transcript}, ${save.at}::timestamptz, ${save.at}::timestamptz)`;
  }
  return id;
}

export async function runPersonaPipeline(t: TestDatabase, persona: Persona, deps: {
  provider: ModelProvider; embeddingClient: EmbeddingClient;
  /** The refresh's publication assessment lines, by profile id (counts and labels only). */
  assessments?: ReadonlyMap<string, Record<string, unknown>>;
  /** Also write the creature's line after each save, as production does
   * (`writeSaveReaction`): the context eval checks the save stance with it.
   * Off for eval:wow, whose call counts it would change. */
  reactions?: boolean;
}): Promise<PipelineResult> {
  const notes: string[] = [];
  const ordered = [...persona.saves].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());
  const saves: JudgedSave[] = ordered.map((save, index) => ({ ref: `S${index + 1}`, at: save.at, kind: save.kind, words: saveWords(save) }));
  const refById = new Map<string, string>();
  const [account] = await t.sql`INSERT INTO accounts (email) VALUES (${`${persona.id}@reading-eval.test`}) RETURNING id`;
  const [profile] = await t.sql`
    INSERT INTO profiles (account_id, type, name, preferred_locale) VALUES (${account!.id}, 'human', ${persona.name}, ${persona.locale}) RETURNING id`;
  const profileId = profile!.id as string;
  const readings: ReadingJudgeInput[] = [];

  for (const [index, save] of ordered.entries()) {
    const id = await insertSave(t, profileId, save);
    refById.set(id, saves[index]!.ref);
    // Production runs derive_signals as a background job with up to 3 attempts
    // (queue.ts DEFAULT_MAX_ATTEMPTS). Dropping a save after one hung call made
    // the eval read people from less evidence than the product would.
    for (let attempt = 1; attempt <= DERIVATION_ATTEMPTS; attempt += 1) {
      try {
        const result = await deriveSignalsForInspiration({ inspirationId: id, reason: 'created' }, {
          db: t.db as never, modelProvider: deps.provider, embeddingClient: deps.embeddingClient, now: new Date(save.at),
        });
        if (result.status !== 'derived') notes.push(`derivation ${saves[index]!.ref}: ${result.status}`);
        if (attempt > 1) notes.push(`derivation ${saves[index]!.ref} succeeded on attempt ${attempt}`);
        break;
      } catch (error) {
        notes.push(`derivation ${saves[index]!.ref} attempt ${attempt} failed: ${errorLine(error)}`);
      }
    }
    if (deps.reactions) {
      try {
        const outcome = await writeSaveReaction(t.db as never, deps.provider, { profileId, inspirationId: id });
        if (outcome !== 'written') notes.push(`reaction ${saves[index]!.ref}: ${outcome}`);
      } catch (error) {
        notes.push(`reaction ${saves[index]!.ref} failed: ${errorLine(error)}`);
      }
    }
    if (index + 1 === Math.min(HUNCH_AFTER_SAVES, ordered.length)) {
      try {
        const outcome = await writeHunchForProfile(t.db as never, deps.provider, { profileId });
        const hunch = outcome === 'written' ? await readCurrentHunch(t.db as never, profileId) : null;
        if (hunch) readings.push(buildPersonaJudgeInput(persona, {
          path: 'hunch', text: hunch.body, citedRefs: hunch.inspirationIds.map(ref => refById.get(ref) ?? '?'),
        }, saves.slice(0, index + 1)));
        else notes.push(`hunch after ${index + 1} saves: ${outcome}`);
      } catch (error) {
        notes.push(`hunch failed: ${errorLine(error)}`);
      }
    }
  }

  const last = ordered.at(-1);
  try {
    const result = await refreshTopOfMindForProfile({ profileId, reason: 'manual' }, {
      db: t.db as never, modelProvider: deps.provider, now: new Date(new Date(last?.at ?? Date.now()).getTime() + 3_600_000),
    });
    if (result.status !== 'versioned' || result.entryCount === 0) notes.push(`top of mind: ${result.status}, ${result.entryCount} entries`);
    if (result.droppedCitations) notes.push(`top of mind dropped ${result.droppedCitations} citations`);
    const assessment = deps.assessments?.get(profileId);
    const harness = assessment?.harness as { chosen?: string; candidates?: number; viable?: number; score?: number | null } | null | undefined;
    const calls = (assessment?.modelCalls as { total?: number } | undefined)?.total;
    if (harness) notes.push(`reading harness: chose ${harness.chosen}, ${harness.candidates} candidates, ${harness.viable} viable, judge score ${harness.score ?? "n/a"}, ${calls ?? "?"} model calls`);
    else if (assessment) notes.push(`reading harness: not used, ${calls ?? "?"} model calls`);
    const why = surfacedNote((assessment?.harness as { surfaced?: unknown } | null | undefined)?.surfaced, refById);
    if (why) notes.push(why);
  } catch (error) {
    notes.push(`top of mind failed: ${errorLine(error)}`);
  }

  const entries = await t.sql`
    SELECT e.id, e.type, e.body, e.belief
    FROM top_of_mind_entries e JOIN top_of_minds m ON m.id = e.top_of_mind_id
    WHERE m.profile_id = ${profileId} AND m.status = 'live' AND e.dismissed_at IS NULL
    ORDER BY e.sort_order, e.id`;
  for (const entry of entries) {
    const cited = await t.sql`
      SELECT DISTINCT ev.inspiration_id FROM top_of_mind_entry_signals es
      JOIN signal_evidence ev ON ev.signal_id = es.signal_id
      WHERE es.entry_id = ${entry.id}`;
    const text = [entry.body as string, entry.belief as string | null].filter(Boolean).join(' ');
    readings.push(buildPersonaJudgeInput(persona, { path: 'top_of_mind', entryType: entry.type as string, text,
      citedRefs: [...new Set(cited.map(row => refById.get(row.inspiration_id as string) ?? '?'))].sort((a, b) => Number(a.slice(1)) - Number(b.slice(1))) }, saves));
  }

  const signalRows = await t.sql`
    SELECT s.statement, s.status, count(ev.id)::int AS evidence FROM signals s
    LEFT JOIN signal_evidence ev ON ev.signal_id = s.id
    WHERE s.profile_id = ${profileId} GROUP BY s.id ORDER BY count(ev.id) DESC, s.statement`;
  const signals = signalRows.map(row => ({ statement: row.statement as string, status: row.status as string, evidence: row.evidence as number }));
  return { readings, notes, signals };
}
