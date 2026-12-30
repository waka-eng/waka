/** A YES HOLDS WHOEVER WRITES, A NO BELONGS TO ITS WORDS, AND NEITHER DELETES
 * WHAT THEY TYPED OR PRESSED (2026-12-29, `tender.ts`, migration 0158).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the model provider, with scripted answers,
 * so which judgement is given is known; and the embedding client, a fixed vector.
 * Every writer of evidence, the triggers, the readers and the stored rows are the
 * real ones on disposable SQL. Every word is invented. */
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { storedAskedLine } from './asked-before.js';
import { readConversationReadings } from './conversation-readings.js';
import { earlierStatements } from './earlier-statement.js';
import { loadGroundSaves } from './ground-saves.js';
import { readLineReactions } from './felt-thoughts.js';
import { setLineReaction } from './line-reactions.js';
import { feltGuesses, loadHunchInput, readCurrentHunch } from './hunches.js';
import { lastTalk } from './last-talk.js';
import { loadRecentLeads } from './lead-collision.js';
import { pastThoughts } from './past-thoughts.js';
import { NO_ANSWERS, withSaveCorrections } from './person-answers.js';
import { podsWithoutStep, readPodStep } from './pod-steps.js';
import { loadReviewAnswerMaterial } from './review-answer-material.js';
import { writeReviewEvidence } from './review-evidence.js';
import { createReviewSession } from './review-sessions.js';
import { saidNo } from './said-no.js';
import { readSaveReaction, readUnsaidReactions, writeSaveReaction } from './save-reactions.js';
import { deriveSignalsForInspiration } from './signal-derivation.js';
import { resolveSignalDuplicate } from './signal-gardener.js';
import { applyCandidates } from './signal-match-or-mint.js';
import { applySignalSupportReview } from './signal-support-apply.js';
import { reviewSignalSupport } from './signal-support-review.js';
import { keepTender, loadLiftable } from './tender.js';
import { readTonightLine } from './tonight-line.js';
import { readWeekReading, weekReadingDue } from './week-reading.js';
import { TRY_ASKS } from '../../../web/src/lib/tried-today.js';
import { prepareConversationOpening, resolveConversationOpening } from './conversation-opening.js';
import { openingSubjectHash } from './chat-openings.js';
import { withdrawFromSignals } from './withdraw-from-signals.js';

let t: TestDatabase, sequence = 0;
beforeAll(async () => { vi.stubEnv('WAKA_BACKGROUND_JOB_AUTODRAIN', '0'); vi.stubEnv('WAKA_ASKED_BEFORE', '1'); t = await createTestDatabase(); });
afterAll(async () => { vi.unstubAllEnvs(); await t?.cleanup(); });

const person = async () => {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`yes-and-no-${sequence += 1}@example.test`}) RETURNING id`;
  return (await t.sql`INSERT INTO profiles(account_id,type,name,preferred_locale) VALUES (${account!.id},'human','Invented','en-US') RETURNING id`)[0]!.id as string;
};
const save = async (p: string, text: string, days = 3) => (await t.sql`INSERT INTO inspirations(profile_id,text,created_at,source) VALUES (${p},${text},now()-${`${days} days`}::interval,'app') RETURNING id`)[0]!.id as string;
const revision = async (id: string) => (await t.sql`SELECT personal_revision::text AS r FROM inspiration_revisions WHERE inspiration_id=${id}`)[0]!.r as string;
/** Judged as the two calls judge it: kept, and what rested on a yes withdrawn. */
const judge = async (p: string, id: string, read: boolean) => { const at = await revision(id); return t.db.transaction(async tx => {
  const kept = await keepTender(tx as never, { profileId: p, inspirationId: id, read, listed: false, revision: at, whole: true });
  if (kept.yes) await withdrawFromSignals(tx as never, p, id, 'if_it_stood');
  return kept; }); };
const verdict = async (id: string) => (await t.sql`SELECT tender FROM inspirations WHERE id=${id}`)[0]!.tender as boolean | null;
const provider = (tender: boolean) => ({ extractSignalCandidates: vi.fn(async () => ({ statements: [], category: null, tender })),
  assessSignalSupport: vi.fn(async (input: { claims: Array<{ signalId: string }>; sources: Array<{ id: string }> }) => ({ assessments: input.claims.map(claim => ({ signalId: claim.signalId, verdict: 'supported', sourceIds: [input.sources[0]!.id] })) })) });
const derive = (id: string, model: unknown) => deriveSignalsForInspiration({ inspirationId: id } as never, { db: t.db as never, modelProvider: model as never,
  embeddingClient: { model: 'test-embedding', embed: async () => Array.from({ length: 768 }, (_, at) => Number(at === 0)) } as never });
const under = async (id: string) => (await t.sql`SELECT signal_id AS id FROM signal_evidence WHERE inspiration_id=${id}`).map(row => row.id as string);
const signalOn = async (p: string, statement: string, saves: readonly string[]) => {
  const id = (await t.sql`INSERT INTO signals(profile_id,statement,status) VALUES (${p},${statement},'emerging') RETURNING id`)[0]!.id as string;
  for (const one of saves) await t.sql`INSERT INTO signal_evidence(signal_id,profile_id,owner_profile_id,inspiration_id) VALUES (${id},${p},${p},${one})`;
  if (saves.length >= 3) await t.sql`UPDATE signals SET status='active' WHERE id=${id}`;
  return id;
};
/** Five saves under one pattern, the first of them his chair. */
const household = async () => {
  const p = await person(), chair = await save(p, 'his chair by the window'), porch = await save(p, 'a stool for the porch', 9);
  const rest = [await save(p, 'two cups by the kettle', 20), await save(p, 'the spare key', 30), await save(p, 'an empty hook', 31)];
  return { p, chair, porch, rest, signal: await signalOn(p, 'I keep one seat for somebody', [chair, porch, ...rest]) };
};

describe('no pattern rests on it again', () => {
  it('after they add an answer, and nothing is asked about it', async () => {
    const { p, chair, signal } = await household();
    await derive(chair, provider(false));
    expect(await under(chair)).toEqual([signal]);
    expect((await judge(p, chair, true)).turned).toBe(true);
    expect(await under(chair)).toEqual([]);
    await t.sql`INSERT INTO reflections(profile_id,inspiration_id,question,answer) VALUES (${p},${chair},'Anything else?','nobody sits there now')`;
    const next = provider(true);
    await derive(chair, next);
    expect(next.assessSignalSupport).not.toHaveBeenCalled();
    expect(await verdict(chair)).toBe(true);
    expect(await under(chair)).toEqual([]);
    expect((await loadGroundSaves(t.db as never, p, [{ id: 'line', signalIds: [signal], min: 1 }])).get('line')?.map(row => row.preview)).not.toContain('his chair by the window');
  });

  it('and a yes that does not turn withdraws what came back by any road', async () => {
    const { p, chair, signal } = await household();
    await t.sql`UPDATE inspirations SET tender=true, tender_revision=${await revision(chair)}::bigint WHERE id=${chair}`;
    expect(await under(chair)).toEqual([signal]);
    expect(await judge(p, chair, true)).toEqual({ yes: true, turned: false });
    expect(await under(chair)).toEqual([]);
  });

  /* EVERY WRITER, BY NAME. Each leaves it out by itself: the table's own guard is off for these. */
  const written: Record<string, (home: Awaited<ReturnType<typeof household>>) => Promise<string[]>> = {
    'signal-support-apply.ts': async ({ p, chair }) => {
      const report = await reviewSignalSupport(t.db as never, { ownerProfileId: p, inspirationId: chair, provider: provider(false) as never, maxCalls: 1 });
      expect(report.items.map(item => item.verdict)).toEqual(['supported']);
      await judge(p, chair, true);
      await expect(applySignalSupportReview(t.db as never, report)).rejects.toThrow('claims changed');
      return under(chair);
    },
    'signal-match-or-mint.ts': async ({ p, chair, porch }) => {
      await judge(p, chair, true);
      /* As its own inspiration, and as an earlier one a new pattern also names. */
      for (const [own, also] of [[chair, porch], [porch, chair]] as const) await t.db.transaction(tx => applyCandidates(tx as never, { profileId: p, evidenceOwnerProfileId: p, inspirationId: own,
        candidates: [{ statement: `Something is left where it was, ${own}`, reason: null, quote: null, quoteSource: null, embedding: Array.from({ length: 768 }, (_, at) => Number(at === (own === chair ? 1 : 2))),
          relatedEvidence: [{ inspirationId: also, quote: 'by the' }] }],
        embeddingModel: 'test-embedding', provider: {} as never, preferredLocale: 'en-US', now: new Date(), beforeWrites: async () => {} } as never));
      expect((await under(porch)).length).toBeGreaterThan(1);
      return under(chair);
    },
    'signal-gardener.ts': async ({ p, chair, signal, rest }) => {
      const kept = await signalOn(p, 'One seat is left for somebody', rest);
      await t.sql`UPDATE signals SET locked_at=now() WHERE id=${kept}`;
      const [a, b] = [kept, signal].sort();
      const [pair] = await t.sql`INSERT INTO signal_duplicates(profile_id,a_signal_id,b_signal_id,similarity) VALUES (${p},${a!},${b!},0.99) RETURNING id`;
      /* Judged, and the retired pattern's own row not withdrawn yet. */
      await t.sql`UPDATE inspirations SET tender=true, tender_revision=${await revision(chair)}::bigint WHERE id=${chair}`;
      expect((await resolveSignalDuplicate(t.db as never, { profileId: p, duplicateId: pair!.id as string, act: 'merge' })).status).toBe('merged');
      expect(await t.sql`SELECT 1 FROM signal_evidence WHERE signal_id=${kept}`).toHaveLength(4);
      return (await under(chair)).filter(id => id !== signal);
    },
  };
  it.each(Object.keys(written))('%s', async name => {
    await t.sql`ALTER TABLE signal_evidence DISABLE TRIGGER signal_evidence_leaves_tender_out`;
    try { expect(await written[name]!(await household())).toEqual([]); }
    finally { await t.sql`ALTER TABLE signal_evidence ENABLE TRIGGER signal_evidence_leaves_tender_out`; }
  });

  it('and there is no writer but those: a new one is added here, with what it does for a yes', () => {
    const src = fileURLToPath(new URL('..', import.meta.url));
    const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter(name => /\.ts$/.test(name) && !/\.test\.ts$/.test(name));
    const writes = (table: string, name: string) => new RegExp(`\\.(?:insert|update)\\(\\s*(?:\\w+\\.)?${table}\\s*\\)|(?:insert\\s+into|update|merge\\s+into|copy)\\s+(?:"?public"?\\.)?"?${name}"?[\\s(]`, 'giu');
    const found = (table: string, name: string) => Object.fromEntries(files.flatMap(file => { const n = readFileSync(join(src, file), 'utf8').match(writes(table, name))?.length; return n ? [[relative('lib', file), n]] : []; }));
    /* The support review renews one that stands, and restores one that went. */
    expect(found('signalEvidence', 'signal_evidence')).toEqual({ 'signal-gardener.ts': 1, 'signal-match-or-mint.ts': 1, 'signal-support-apply.ts': 2 });
    expect(Object.keys(written).sort()).toEqual(['signal-gardener.ts', 'signal-match-or-mint.ts', 'signal-support-apply.ts']);
    /* What an answer to a review stands on: the case below. */
    expect(found('signalReviewEvidence', 'signal_review_evidence')).toEqual({ 'review-evidence.ts': 1 });
  });

  it('nor does a row anybody writes by hand', async () => {
    const { p, chair, porch } = await household(), other = await signalOn(p, 'Another one', [porch]);
    await judge(p, chair, true);
    await t.sql`INSERT INTO signal_evidence(signal_id,profile_id,owner_profile_id,inspiration_id) VALUES (${other},${p},${p},${chair})`;
    expect(await under(chair)).toEqual([]);
  });

  it('nor an answer that was about it and something else: the answer stays, and stands under nothing', async () => {
    const { p, chair, porch, signal } = await household(), answerId = randomUUID();
    const session = (await createReviewSession(t.db as never, p, { id: randomUUID(), inspirationIds: [chair, porch] }))!;
    await t.sql`INSERT INTO review_answers(id,profile_id,session_id,question_job_id,input_hash,context_hash,answer,source_count) VALUES (${answerId},${p},${session.id},${randomUUID()},'fixture','fixture','Both are for whoever comes by',2)`;
    for (const id of [chair, porch]) await t.sql`INSERT INTO review_answer_sources(profile_id,session_id,answer_id,inspiration_id,source_revision,referenced)
      SELECT ${p},${session.id},${answerId},${id},personal_revision,true FROM inspiration_revisions WHERE inspiration_id=${id}`;
    const before = (await loadReviewAnswerMaterial(t.db as never, p, answerId))!;
    await t.db.transaction(tx => writeReviewEvidence(tx as never, before, signal));
    await judge(p, chair, true);
    expect(await t.sql`SELECT 1 FROM signal_review_evidence WHERE answer_id=${answerId}`).toHaveLength(0);
    const after = (await loadReviewAnswerMaterial(t.db as never, p, answerId))!;
    expect(after.sources).toEqual([]);
    await expect(t.db.transaction(tx => writeReviewEvidence(tx as never, after, signal))).rejects.toThrow('No eligible review witness');
    expect((await t.sql`SELECT answer FROM review_answers WHERE id=${answerId}`)[0]!.answer).toBe('Both are for whoever comes by');
  });
});

describe('a no belongs to the words it was given for', () => {
  const PAINFUL = 'my dog died this morning';
  const lifted = async (p: string, id: string) => [(await loadLiftable(t.db as never, p, [id])).has(id), Boolean((await loadHunchInput(t.db as never, p))?.saves.some(row => row.id === id))];
  const photo = (p: string, id: string, read: string | null) => t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,s3_key,content_type,enrichment_status,enrichment_text) VALUES (${p},${id},'image','/invented',${randomUUID()},'image/png',${read ? 'ready' : 'pending'},${read})`;
  const changes: Record<string, { first?: (p: string, id: string) => Promise<unknown>; then: (p: string, id: string) => Promise<unknown> }> = {
    'their text': { then: (_, id) => t.sql`UPDATE inspirations SET text=${PAINFUL} WHERE id=${id}` },
    'an answer added': { then: (p, id) => t.sql`INSERT INTO reflections(profile_id,inspiration_id,question,answer) VALUES (${p},${id},'What of it?',${PAINFUL})` },
    'an answer changed': { first: (p, id) => t.sql`INSERT INTO reflections(profile_id,inspiration_id,question,answer) VALUES (${p},${id},'What of it?','a quiet one')`, then: (_, id) => t.sql`UPDATE reflections SET answer=${PAINFUL} WHERE inspiration_id=${id}` },
    'a photo read': { first: (p, id) => photo(p, id, null), then: (_, id) => t.sql`UPDATE attachments SET enrichment_status='ready', enrichment_text=${`Words: ${PAINFUL}\nImage: A page on a table.`} WHERE inspiration_id=${id}` },
    'a recording put right': { first: (p, id) => t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,s3_key,content_type,enrichment_status,enrichment_text) VALUES (${p},${id},'audio','/invented',${randomUUID()},'audio/mp4','ready','my dog tried this morning')`,
      then: (_, id) => t.sql`UPDATE attachments SET transcript_correction=${PAINFUL} WHERE inspiration_id=${id}` },
  };
  it.each(Object.keys(changes))('and goes in the same write with %s, so our own list speaks', async name => {
    const p = await person(), id = await save(p, 'the room by the garden'), { first, then } = changes[name]!;
    await first?.(p, id);
    await judge(p, id, false);
    expect(await verdict(id)).toBe(false);
    expect(await lifted(p, id)).toEqual([true, true]);
    await then(p, id);
    expect(await verdict(id)).toBeNull();
    expect(await lifted(p, id)).toEqual([false, false]);
  });

  it('while the same words keep it, and hiding, sorting or reading it again changes nothing; a string that died is left alone all the same', async () => {
    const p = await person(), id = await save(p, '기타 줄이 죽었어');
    expect(await lifted(p, id)).toEqual([false, false]);
    await judge(p, id, false);
    await t.sql`UPDATE inspirations SET text=text, category='work', visibility='public', updated_at=now() WHERE id=${id}`;
    await photo(p, id, null);
    expect(await verdict(id)).toBe(false);
    /* It was brought up until 2026-12-30. A reader's no does not outweigh our own list: one that missed "다음 주에
       수술한다" had a thought said over it. The price is a line like this one, kept and never brought up. */
    expect(await lifted(p, id)).toEqual([false, false]);
    const plain = await save(p, '창가 자리가 비었어'); await judge(p, plain, false);
    expect(await lifted(p, plain)).toEqual([true, true]);
  });

  it('and a yes stays a yes until the new words are read', async () => {
    const p = await person(), id = await save(p, 'his chair by the window');
    await judge(p, id, true);
    await t.sql`UPDATE inspirations SET text='a chair for the porch' WHERE id=${id}`;
    await t.sql`INSERT INTO reflections(profile_id,inspiration_id,question,answer) VALUES (${p},${id},'What of it?','blue, with arms')`;
    expect(await verdict(id)).toBe(true);
    await judge(p, id, false);
    expect(await verdict(id)).toBe(false);
  });
});

describe('a line of an earlier reading', () => {
  const PAST = 'His chair by the window stays where he left it.', NOW_SAID = 'A stool waits on the porch.', KEY = 'The spare key waits for whoever comes first.';
  const readings = async (kept = false) => {
    const home = await household(), { p, chair, porch, rest, signal } = home, ids: string[] = [];
    for (const [version, status, body, from] of [[1, 'superseded', PAST, [chair, porch]], [2, 'superseded', KEY, [rest[1]!, porch]], [3, 'live', NOW_SAID, [porch]]] as const) {
      const [reading] = await t.sql`INSERT INTO top_of_minds(profile_id,version,reason,status,created_at,replaced_at) VALUES (${p},${version},'initial',${status},now()+${`${version} minutes`}::interval,${status === 'live' ? null : new Date(Date.now() + 600_000).toISOString()}) RETURNING id`;
      const [line] = await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,sort_order,ground_save_ids,pinned_at,created_at) VALUES (${reading!.id},'pattern',${body},0,${JSON.stringify(from)}::text::jsonb,${kept && version === 1 ? new Date().toISOString() : null},now()+interval '1 hour') RETURNING id`;
      await t.sql`INSERT INTO top_of_mind_entry_signals(entry_id,signal_id,owner_profile_id) VALUES (${line!.id},${signal},${p})`;
      ids.push(line!.id as string);
    }
    return { ...home, ids };
  };
  const READERS: Record<string, (p: string) => Promise<string[]>> = {
    'a chat asked how their thinking changed': async p => (await readConversationReadings(t.db as never, p, 'how has my thinking changed?')).map(row => row.text),
    'what home says when every line asks': async p => (await earlierStatements(t.db as never, p, ['What waits for them there?'], [])).map(row => row.body),
    'the thoughts over time': async p => (await pastThoughts(t.db as never, p)).thoughts.map(row => row.text),
    'what the next line is told it already said': async p => (await loadRecentLeads(t.db as never, p)).map(row => row.body),
  };
  it.each([false, true])('is in no reader once what it was written from is judged yes (pinned: %s)', async kept => {
    const { p, chair } = await readings(kept), all = async () => Object.fromEntries(await Promise.all(Object.entries(READERS).map(async ([name, read]) => [name, await read(p)] as const)));
    for (const [name, lines] of Object.entries(await all())) expect(lines, name).toContain(PAST);
    await judge(p, chair, true);
    for (const [name, lines] of Object.entries(await all())) expect(lines, name).not.toContain(PAST);
    /* The others are said as before. */
    expect((await all())['what the next line is told it already said']).toContain(KEY);
  });

  it('and a chat already begun on it keeps the words it began with', async () => {
    const { p, chair, ids } = await readings();
    const begun = async () => (await readConversationReadings(t.db as never, p, '', [ids[0]!])).map(row => row.text);
    const before = await begun();
    await judge(p, chair, true);
    expect(before).toEqual([PAST]);
    expect(await begun()).toEqual(before);
  });
});

describe('a yes deletes nothing they typed or pressed', () => {
  const GUESS = 'You keep the chair for guests', THOUGHT = 'The chair made room in the shed', TOLD = 'It was the window all along';
  const written = async () => {
    const p = await person(), chair = await save(p, '', 0.5), shed = await save(p, 'cleared out the shed', 0.4), porch = await save(p, 'a stool for the porch', 0.3);
    await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,s3_key,content_type,enrichment_status,enrichment_text) VALUES (${p},${chair},'image','/invented',${randomUUID()},'image/png','ready','A chair by the window.')`;
    const guess = (body: string, status: string, correction: string | null) => t.sql`INSERT INTO hunches(profile_id,body,inspiration_ids,status,correction) VALUES (${p},${body},${[chair, shed]},${status},${correction})`;
    await guess(GUESS, 'declined', 'No, it was never for guests'); await guess('You like an empty seat', 'affirmed', null); await guess('You wait for somebody', 'pending', null);
    await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,connects_to,closer,closer_to,closer_at) VALUES (${p},${shed},${THOUGHT},${[chair]},'I cleared it to have somewhere to work',${THOUGHT},now())`;
    await t.sql`INSERT INTO save_reactions(profile_id,inspiration_id,line,connects_to) VALUES (${p},${porch},'The porch gets what the window had',${[chair]})`;
    const [reading] = await t.sql`INSERT INTO top_of_minds(profile_id,version,reason,status) VALUES (${p},1,'initial','live') RETURNING id`;
    for (const [at, closer] of ['Not the window, the light', null].entries()) {
      const [line] = await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,sort_order) VALUES (${reading!.id},'pattern',${`Where does the light go, ${at}?`},${at}) RETURNING id`;
      await t.sql`INSERT INTO asked_before(profile_id,entry_id,top_of_mind_id,body_revision,inspiration_id,span,sentence,answered_at,closer,closer_at)
        VALUES (${p},${line!.id},${reading!.id},1,${chair},'by the window',${closer ? TOLD : 'Nobody asked'},now(),${closer},${closer ? new Date().toISOString() : null})`;
    }
    const [group] = await t.sql`INSERT INTO groups(name,join_code,kind) VALUES ('Invented',${randomUUID().slice(0, 12)},'cohort') RETURNING id`, [pod] = await t.sql`INSERT INTO groups(name,join_code,kind,parent_group_id) VALUES ('Invented pod',${randomUUID().slice(0, 12)},'pod',${group!.id}) RETURNING id`;
    const groupId = group!.id as string, podId = pod!.id as string;
    await t.sql`INSERT INTO group_members(group_id,profile_id,role) VALUES (${groupId},${p},'member'), (${podId},${p},'member')`;
    for (const answer of ['partly', null]) {
      await t.sql`INSERT INTO week_readings(group_id,profile_id,body,inspiration_ids,saves_read,verdict,written_at) VALUES (${groupId},${p},${`the week, ${answer}`},${[chair]},3,${answer},now()-${answer ? '1 minute' : '1 day'}::interval)`;
      await t.sql`INSERT INTO tonight_lines(group_id,profile_id,evening,body,inspiration_ids,trace,verdict) VALUES (${groupId},${p},${answer ? '2026-12-28' : '2026-12-27'},${`tonight, ${answer}`},${[chair]},'{}'::jsonb,${answer})`;
    }
    await t.sql`INSERT INTO pod_steps(pod_group_id,body,inspiration_ids,from_shown,answer) VALUES (${podId},'Sit by a window together',${[chair, shed]},true,'done')`;
    return { p, chair, shed, porch, groupId, podId };
  };
  const theirs = async ({ p, podId }: Awaited<ReturnType<typeof written>>) => ({
    guesses: (await t.sql`SELECT status, correction FROM hunches WHERE profile_id=${p} ORDER BY status`).map(row => [row.status, row.correction]),
    thoughts: (await t.sql`SELECT closer FROM save_reactions WHERE profile_id=${p}`).map(row => row.closer), told: (await t.sql`SELECT closer FROM asked_before WHERE profile_id=${p} AND sentence IS NOT NULL`).map(row => row.closer),
    week: (await t.sql`SELECT verdict FROM week_readings WHERE profile_id=${p}`).map(row => row.verdict), tonight: (await t.sql`SELECT verdict FROM tonight_lines WHERE profile_id=${p}`).map(row => row.verdict),
    step: (await t.sql`SELECT answer FROM pod_steps WHERE pod_group_id=${podId}`).map(row => row.answer) });
  /** Every reader that would say one of them again, or hand it to a writer. */
  const lifted = async ({ p, chair, shed, groupId, podId }: Awaited<ReturnType<typeof written>>) => ({
    guess: (await loadHunchInput(t.db as never, p))!.declined.map(row => row.body).sort(), thought: (await readSaveReaction(t.db as never, p, shed))?.closer ?? null,
    writer: (await withSaveCorrections(t.db as never, p, NO_ANSWERS, new Date())).corrections.map(row => row.before).sort(), told: (await storedAskedLine(t.db as never, p, chair)).includes(TOLD),
    week: (await readWeekReading(t.db as never, p, groupId))?.verdict ?? null, tonight: (await readTonightLine(t.db as never, p, groupId))?.verdict ?? null, step: (await readPodStep(t.db as never, podId))?.answer ?? null });
  const refused = async (p: string) => (await saidNo(t.db as never, p)).map(row => row.words).sort();

  it('it hides them, keeps every refusal working, and they are back when it is judged no', async () => {
    const all = await written(), { p, chair, porch } = all, before = await lifted(all);
    expect(before).toEqual({ guess: [THOUGHT, GUESS].sort(), thought: 'I cleared it to have somewhere to work', writer: [THOUGHT, TOLD].sort(), told: true, week: 'partly', tonight: 'partly', step: 'done' });
    const no = await refused(p);
    expect(no).toEqual([GUESS, THOUGHT, TOLD].sort());

    await judge(p, chair, true);
    /* What WAKA wrote and nobody answered went. */
    expect(await theirs(all)).toEqual({ guesses: [['affirmed', null], ['declined', 'No, it was never for guests']], thoughts: ['I cleared it to have somewhere to work'], told: ['Not the window, the light'], week: ['partly'], tonight: ['partly'], step: ['done'] });
    expect(await lifted(all)).toEqual({ guess: [], thought: null, writer: [], told: false, week: null, tonight: null, step: null });
    expect((await readUnsaidReactions(t.db as never, p)).map(row => row.inspirationId)).not.toContain(porch);
    expect(await refused(p)).toEqual(no);

    /* Their answer says what the picture was, and it is read again. (What answered the old question goes with
       any change of the inspiration it was read in, as before this: migration 0148.) */
    await t.sql`INSERT INTO reflections(profile_id,inspiration_id,question,answer) VALUES (${p},${chair},'What of it?','the one for the shop window')`;
    expect(await judge(p, chair, false)).toEqual({ yes: false, turned: false });
    expect(await verdict(chair)).toBe(false);
    expect(await lifted(all)).toEqual({ ...before, writer: [THOUGHT], told: false });
    expect(await refused(p)).toEqual([GUESS, THOUGHT].sort());
  });

  it('a week whose answered reading is hidden may be read again, and an answered step gives way to no other', async () => {
    const { p, chair, groupId } = await written();
    await t.sql`INSERT INTO group_moments(group_id,title,starts_at,ends_at) VALUES (${groupId},'first',now()-interval '6 days',now()+interval '1 day')`;
    for (const text of ['two cups by the kettle', 'the spare key', 'an empty hook', 'a bench for the yard']) await save(p, text, 1);
    await t.sql`UPDATE week_readings SET written_at=now()+interval '1 minute' WHERE profile_id=${p}`;
    expect(await weekReadingDue(t.db as never, { profileId: p, groupId })).toBe('current');
    const steps = await podsWithoutStep(t.db as never, groupId);
    await judge(p, chair, true);
    expect(await readWeekReading(t.db as never, p, groupId)).toBeNull();
    expect(await weekReadingDue(t.db as never, { profileId: p, groupId })).toBe('due');
    expect([steps, await podsWithoutStep(t.db as never, groupId)]).toEqual([0, 0]);
  });

  it('and no second line is paid for where theirs stands', async () => {
    const { p, shed } = await written(), reactToSave = vi.fn();
    expect(await writeSaveReaction(t.db as never, { reactToSave }, { profileId: p, inspirationId: shed })).toBe('skipped');
    expect(reactToSave).not.toHaveBeenCalled();
  });

  it('a principle they answered is kept when a pattern under it loses what it stood on', async () => {
    const { p, chair, porch, rest } = await household(), under = await signalOn(p, 'A place is left open', [chair, porch, rest[0]!]), made: string[] = [];
    for (const [statement, value] of [['I leave the door open.', 'not_true'], ['I keep a light on.', 'true'], ['I set one more cup.', null]] as const) {
      const [row] = await t.sql`INSERT INTO principles(profile_id,statement,state,origin,rank,held_since) VALUES (${p},${statement},'held','minted',${made.length + 1},${value === 'true' ? new Date().toISOString() : null}) RETURNING id`;
      await t.sql`INSERT INTO principle_signals(principle_id,signal_id,profile_id) VALUES (${row!.id},${under},${p})`;
      if (value) await t.sql`INSERT INTO feedback(profile_id,target_type,target_id,value) VALUES (${p},'principle',${row!.id},${value})`;
      made.push(statement);
    }
    await judge(p, chair, true);
    expect((await t.sql`SELECT statement FROM principles WHERE profile_id=${p} ORDER BY rank`).map(row => row.statement)).toEqual(made.slice(0, 2));
    expect(await refused(p)).toContain('I leave the door open.');
  });
});

describe('what they felt at a thought keeps nothing of it on home', () => {
  const GUESS = 'You keep the chair for somebody';
  const felt = async (kind: string) => {
    const p = await person(), chair = await save(p, ''), shed = await save(p, 'cleared out the shed');
    await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,s3_key,content_type,enrichment_status,enrichment_text) VALUES (${p},${chair},'image','/invented',${randomUUID()},'image/png','ready','A chair by the window.')`;
    const [guess] = await t.sql`INSERT INTO hunches(profile_id,body,inspiration_ids) VALUES (${p},${GUESS},${[chair, shed]}) RETURNING id`;
    await t.sql`INSERT INTO line_reactions(profile_id,hunch_id,body_revision,kind) VALUES (${p},${guess!.id},1,${kind})`;
    return { p, chair, kept: async () => (await feltGuesses(t.db as never, p, await readLineReactions(t.db as never, p), [])).map(row => row.body) };
  };
  it.each(['moved', 'try'])('a guess they felt something at is neither said nor kept while it is a yes, and is there again on a no (%s)', async kind => {
    const { p, chair, kept } = await felt(kind);
    expect(await kept()).toEqual([GUESS]);
    await judge(p, chair, true);
    expect(await kept()).toEqual([]);
    expect(await readCurrentHunch(t.db as never, p)).toBeNull();
    /* What they pressed is theirs and stays. */
    expect((await t.sql`SELECT kind FROM line_reactions WHERE profile_id=${p}`).map(row => row.kind)).toEqual([kind]);
    await t.sql`INSERT INTO reflections(profile_id,inspiration_id,question,answer) VALUES (${p},${chair},'What of it?','the one for the shop window')`;
    await judge(p, chair, false);
    expect(await kept()).toEqual([GUESS]);
    expect((await readCurrentHunch(t.db as never, p))?.body).toBe(GUESS);
  });

  it.each(['the source', 'one it was opened beside', 'what it is pointed at', 'under the line it was opened on'])('a talk begun on it is led to and not quoted, nor brought up the next day (%s)', async how => {
    const { p, chair } = await felt('try'), other = await save(p, 'a stool for the porch'), chat = randomUUID();
    const [reading] = await t.sql`INSERT INTO top_of_minds(profile_id,version,reason,status) VALUES (${p},1,'initial','live') RETURNING id`;
    const [line] = await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,sort_order,ground_save_ids) VALUES (${reading!.id},'pattern','Another line.',0,${JSON.stringify([chair])}::text::jsonb) RETURNING id`;
    const of = (kind: string, id: string) => ({ kind, id, hash: 'x' }), opening = { version: 1, locale: 'en-US', hash: 'x', kind: 'source', why: false,
      source: how === 'the source' ? of('inspiration', chair) : how.startsWith('under') ? of('top_of_mind_entry', line!.id as string) : of('inspiration', other), supports: how.startsWith('one') ? [of('inspiration', chair)] : [] };
    await t.sql`INSERT INTO conversations(id,profile_id,subject_hash,revision,opening,initial_inspiration_id) VALUES (${chat},${p},${openingSubjectHash('hunch', '', GUESS)},2,${JSON.stringify(opening)}::text::jsonb,${how.startsWith('what') ? chair : null})`;
    for (const [at, words] of [TRY_ASKS[1]!, 'Sit in it for ten minutes'].entries()) await t.sql`INSERT INTO conversation_messages(id,profile_id,conversation_id,position,role,content) VALUES (${randomUUID()},${p},${chat},${at + 1},'user',${words})`;
    const tried = async () => (await readLineReactions(t.db as never, p)).get(GUESS)?.tried;
    expect(await tried()).toEqual({ id: chat, said: 'Sit in it for ten minutes' });
    expect((await lastTalk(t.db as never, p))?.id).toBe(chat);
    await judge(p, chair, true);
    expect(await tried()).toEqual({ id: chat, said: null });
    expect(await lastTalk(t.db as never, p)).toBeNull();
  });

  it.each(['a guess', 'a pattern over three', 'a pattern over one'])('a talk begun on %s still opens on its words after a yes, and after a no as long as what it was begun on reads as it did', async how => {
    const guess = how === 'a guess', p = await person(), chair = await save(p, guess ? '' : 'his chair by the window', 9), others = [await save(p, 'two cups by the kettle', 8), await save(p, 'the spare key', 7)];
    if (guess) await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,s3_key,content_type,enrichment_status,enrichment_text) VALUES (${p},${chair},'image','/invented',${randomUUID()},'image/png','ready','Image: A chair by the window.')`;
    const id = guess ? (await t.sql`INSERT INTO hunches(profile_id,body,inspiration_ids) VALUES (${p},${GUESS},${[others[0]!, chair]}) RETURNING id`)[0]!.id as string
      : await signalOn(p, GUESS, how === 'a pattern over one' ? [chair] : [chair, ...others]);
    if (guess) await t.sql`INSERT INTO line_reactions(profile_id,hunch_id,body_revision,kind) VALUES (${p},${id},1,'try')`;
    const begin = async () => { for (const first of [chair, ...others]) { const made = await prepareConversationOpening(t.db as never, p, { locale: 'en-US', text: GUESS, source: { kind: 'inspiration', id: first, hunch: id } } as never); if (made) return made as { source: { id: string }; supports: { id: string }[] }; } return null; };
    const talk = (await begin())!, opens = async (who = p) => resolveConversationOpening(t.db as never, who, talk), WORDS = { available: true, ask: GUESS };
    expect(await opens()).toMatchObject(WORDS);
    await judge(p, chair, true);
    expect(await opens()).toMatchObject(WORDS);
    if (how !== 'a pattern over three') expect(await begin()).toBeNull();
    expect(await opens(await person())).toMatchObject({ available: false });
    /* A photo alone is judged again with an answer; typed words only once they are edited, and a talk begun on the old ones says so, truly. */
    if (guess) await t.sql`INSERT INTO reflections(profile_id,inspiration_id,question,answer) VALUES (${p},${chair},'What of it?','the one for the shop window')`;
    else await t.sql`UPDATE inspirations SET text='a chair for the shop' WHERE id=${chair}`;
    await judge(p, chair, false);
    expect(await verdict(chair)).toBe(false);
    const edited = !guess && [talk.source, ...talk.supports].some(row => row.id === chair);
    expect(await opens()).toMatchObject(edited ? { available: false } : WORDS);
  });

  it('a guess they neither answered nor felt anything at is kept for the chat they began on it, and said nowhere; one without a chat goes', async () => {
    const p = await person(), chair = await save(p, 'his chair by the window', 9), kettle = await save(p, 'two cups by the kettle', 8), other = await person(), theirChair = await save(other, 'a stool');
    const guess = async (who: string, body: string, on: string[], status = 'pending') => (await t.sql`INSERT INTO hunches(profile_id,body,inspiration_ids,status) VALUES (${who},${body},${on},${status}) RETURNING id`)[0]!.id as string;
    const talked = await guess(p, GUESS, [kettle, chair]), alone = await guess(p, 'Nobody opened this one', [chair, kettle], 'replaced'), left = await guess(p, 'They deleted that chat', [chair, kettle], 'replaced');
    const talk = async (id: string, body: string, gone = false) => {
      const made = await prepareConversationOpening(t.db as never, p, { locale: 'en-US', text: body, source: { kind: 'inspiration', id: body === GUESS ? kettle : chair, hunch: id } } as never);
      expect(made).not.toBeNull();
      await t.sql`INSERT INTO conversations(id,profile_id,subject_hash,opening,deleted_at) VALUES (${randomUUID()},${p},${openingSubjectHash('hunch', '', body)},${JSON.stringify(made)}::text::jsonb,${gone ? new Date().toISOString() : null})`;
      return made;
    };
    const opening = await talk(talked, GUESS);
    await talk(left, 'They deleted that chat', true);
    /* Somebody else's chat that names it holds nothing of this person's. */
    await t.sql`INSERT INTO conversations(id,profile_id,opening) VALUES (${randomUUID()},${other},${JSON.stringify({ version: 1, locale: 'en-US', hash: 'x', kind: 'source', why: false, source: { kind: 'inspiration', id: theirChair, hash: 'x' }, supports: [], hunch: { id: alone, hash: 'x' } })}::text::jsonb)`;
    expect((await readCurrentHunch(t.db as never, p))?.body).toBe(GUESS);
    await judge(p, chair, true);
    expect((await t.sql`SELECT id FROM hunches WHERE profile_id=${p}`).map(row => row.id)).toEqual([talked]);
    expect(await resolveConversationOpening(t.db as never, p, opening)).toMatchObject({ available: true, ask: GUESS });
    expect(await readCurrentHunch(t.db as never, p)).toBeNull();
    expect(JSON.stringify(await loadHunchInput(t.db as never, p))).not.toContain(GUESS);
    expect(await prepareConversationOpening(t.db as never, p, { locale: 'en-US', text: GUESS, source: { kind: 'inspiration', id: kettle, hunch: talked } } as never)).toBeNull();
  });

  /* 2026-12-30: a phone still showing a line from an hour ago gave a face to it, and the face kept it standing. */
  it.each(['a line', 'a pattern on it alone', 'a pattern on others too', 'a guess'] as const)('a face given to %s a phone still holds is taken only while WAKA would say it; taking one back always works', async how => {
    const p = await person(), chair = await save(p, 'his chair by the window'), cups = await save(p, 'two cups by the kettle', 8), WORDS = 'You keep one seat for somebody.';
    const accountId = (await t.sql`SELECT account_id AS id FROM profiles WHERE id=${p}`)[0]!.id as string;
    const id = how === 'a guess' ? (await t.sql`INSERT INTO hunches(profile_id,body,inspiration_ids) VALUES (${p},${WORDS},${[chair, cups]}) RETURNING id`)[0]!.id as string
      : how !== 'a line' ? await signalOn(p, WORDS, how.endsWith('alone') ? [chair] : [chair, cups]) : await (async () => {
        const [reading] = await t.sql`INSERT INTO top_of_minds(profile_id,version,reason,status) VALUES (${p},1,'initial','live') RETURNING id`;
        return (await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,sort_order,ground_save_ids) VALUES (${reading!.id},'pattern',${WORDS},0,${JSON.stringify([chair, cups])}::text::jsonb) RETURNING id`)[0]!.id as string;
      })();
    const press = async (kind: 'think' | 'try' | null) => (await setLineReaction(t.db as never, { accountId, profileId: p, entryId: id, line: WORDS, kind })).status;
    const kinds = async () => (await t.sql`SELECT kind FROM line_reactions WHERE profile_id=${p}`).map(row => row.kind);
    expect(await press('think')).toBe('kept');
    await judge(p, chair, true);
    const said = how === 'a pattern on others too';
    expect(await press('try')).toBe(said ? 'kept' : 'missing');
    expect(await kinds()).toEqual([said ? 'try' : 'think']);
    expect(await press(null)).toBe('kept');
    expect(await kinds()).toEqual([]);
    expect(await press('think')).toBe(said ? 'kept' : 'missing');
  });
});
