/**
 * THE PRETEND COHORT, SCORED (goal `the-week-comes-home`, Phase 9).
 *
 *     DB_CONNECTION_URL=postgres://localhost:5432/<disposable> pnpm eval:cohort [--label=name] [--out=dir]
 *
 * Fifty-two people from `cohort-personas.ts` live one week in a cohort on a
 * disposable schema, through the CURRENT code: each person's saves go
 * through the reading pipeline (tools/eval/pipeline.ts: derivation, the
 * hunch, top of mind), then they join the cohort, put about four in five
 * saves in it under the talk they were kept at, and say yes to a pod with
 * their city. Then four numbers:
 *
 *   1. READING ACCURACY: the share of people whose reading names their
 *      hidden want (the judge's truth markers, packages/api/src/lib/wow-judge.ts),
 *      Korean (Korean and mixed writers) and English separately;
 *   2. SUGGESTION PRECISION: of everyone the cohort shows a person beside
 *      their saves ("who else kept this"), the share from their planted group;
 *   3. POD PURITY: for each proposed pod, the share of its largest planted
 *      group, averaged over pods;
 *   4. COVERAGE: the share of people with at least one suggestion from their
 *      own planted group.
 *
 * It runs on the fake client (tools/eval/fake-model.ts) and the hash
 * embedding only: no key is read, `fetch` throws, and `--live` is refused.
 * A live run waits for the founder's budget numbers.
 *
 * `--photos=N` (0 to 100): about N in a hundred of the placed saves are turned
 * into photos before anyone is matched: no typed words, the same words read
 * off the picture. The personas already save some slides as photos and some links;
 * a real hall may save far more. The readings are written before this, so only who
 * else, meetings and pods can move.
 *
 * `--principles` (or `--principles=N`, 0 to 100): every person (or about N in
 * a hundred) is taken to have shared their planted principle, and one more
 * table is printed: PRINCIPLE-ONLY precision, the share of the people nearest
 * a person's principle who are from their planted group. REPORTED ONLY (goal
 * `principles-find-people`, phase 1): no product code reads a principle for
 * matching, and every other number of the run is what it is without the
 * flag. Since phase 6 the planted principles are also written and put in the
 * cohort, and a second table reads the names the principle door shows under
 * each (`readSharedPrinciples`, the two sides of the choice). The hash embedding reads words, so the
 * same choice in other words scores low and the opposite choice in the same
 * words scores high: this line is a floor and a warning, not a forecast.
 *
 * A GUIDE, NOT PROOF. The people are templates; the fake client reads words,
 * not meaning; the judge here is the lexical one. A number that moves here
 * says the code moved in that direction for this pretend week, nothing
 * more. The real checks are the five Korean-speaking students on January 10
 * and the cohort itself.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { SAVES_READ_BUCKETS } from '../../packages/api/src/lib/cohort-assumptions.js';
const bucketOf = (saves: number) => saves >= 15 ? '15+' : saves >= 8 ? '8-14' : saves >= 5 ? '5-7' : saves >= 3 ? '3-4' : 'under-3';
const args = process.argv.slice(2);
const flag = (name: string) => args.find(arg => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
function refuse(message: string): never { console.error(`[eval:cohort] refused: ${message}`); process.exit(2); }
if (args.includes('--live')) refuse('this eval runs on the fake client only; a live run needs the founder\'s budget numbers first.');

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);
let databaseUrl: URL;
try { databaseUrl = new URL(process.env.DB_CONNECTION_URL ?? ''); } catch { refuse('set DB_CONNECTION_URL to a local disposable Postgres.'); }
if (!LOCAL_HOSTS.has(databaseUrl.hostname)) refuse('DB_CONNECTION_URL must point at localhost.');
if (databaseUrl.searchParams.has('options')) refuse('DB_CONNECTION_URL must not carry options; the run sets its own schema.');
const label = flag('label') ?? 'fake';
if (!/^[a-z0-9-]+$/u.test(label)) refuse('--label may use a to z, 0 to 9 and hyphens only');

const photos = Number(flag('photos') ?? 0);
if (!Number.isFinite(photos) || photos < 0 || photos > 100) refuse('--photos is a number from 0 to 100');
const principlesOn = args.includes('--principles') || flag('principles') !== undefined;
const principles = Number(flag('principles') ?? 100);
if (!Number.isFinite(principles) || principles < 0 || principles > 100) refuse('--principles is a number from 0 to 100');

{
  const verbose = args.includes('--verbose');
  const quiet = (write: (...line: unknown[]) => void) => (...line: unknown[]) => {
    if (!verbose && typeof line[0] === 'string' && /^\[(?:performance-stage|top-of-mind|openrouter|model-usage|signals?|derive|hunch|save-reaction)/u.test(line[0])) return;
    write(...line);
  };
  console.log = quiet(console.log.bind(console));
  console.info = quiet(console.info.bind(console));
  console.warn = quiet(console.warn.bind(console));
}
process.env.NODE_ENV = 'test';
process.env.WAKA_BACKGROUND_JOB_AUTODRAIN = '0';
for (const key of ['OPENAI_API_KEY', 'OPENROUTER_API_KEY', 'GEMINI_API_KEY']) delete process.env[key];
globalThis.fetch = (async () => { throw new Error('the cohort eval makes no network calls'); }) as typeof fetch;

const { createTestDatabase } = await import('../../packages/api/test/helpers/db.js');
const { createHeuristicReadingJudge } = await import('../../packages/api/src/lib/wow-judge.js');
const { COHORT_NOTICE_VERSION } = await import('../../packages/api/src/lib/cohort-notice.js');
const { createCohort, joinCohort, listMoments, placeInCohort, replaceMoments } = await import('../../packages/api/src/lib/cohorts.js');
const { readWhoElse, WHO_ELSE_LIMIT } = await import('../../packages/api/src/lib/who-else.js');
const { decidePodProposal, listPodProposals, proposePods, setPodOptIn } = await import('../../packages/api/src/lib/pods.js');
const { readPodStep, writePodSteps } = await import('../../packages/api/src/lib/pod-steps.js');
const { answerMeeting, readMeetingTotals, readMyMeetings, suggestMeetings } = await import('../../packages/api/src/lib/meetings.js');
const { readWeekReading, readWeekReadingTotals, writeWeekReading } = await import('../../packages/api/src/lib/week-reading.js');
const { buildPersonaJudgeInput, runPersonaPipeline } = await import('./pipeline.js');
const { createFakeEmbeddingClient, createFakeModelProvider, hashEmbedding, FAKE_EMBEDDING_MODEL } = await import('./fake-model.js');
const { buildCohort, cohortMoments, COHORT_TIMEZONE, plantedOver, PRINCIPLE_TWINS, TWINS } = await import('./cohort-personas.js');
const { readSharedPrinciples, PRINCIPLE_SHARE_CONSENT_VERSION } = await import('../../packages/api/src/lib/cohort-principles.js');

const people = buildCohort();
const provider = createFakeModelProvider();
const embeddingClient = createFakeEmbeddingClient();
const judge = createHeuristicReadingJudge();
const t = await createTestDatabase();
const scoped = new URL(databaseUrl.toString());
scoped.searchParams.set('options', `-c search_path=${t.schemaName}`);
process.env.DB_CONNECTION_URL = scoped.toString();
const db = t.db as never;

const pct = (n: number, d: number) => (d ? Math.round((1000 * n) / d) / 10 : 0);

try {
  /* The organizer and the week. */
  const [account] = await t.sql`INSERT INTO accounts (email, email_verified_at) VALUES ('organizer@cohort-eval.test', now()) RETURNING id`;
  const [owner] = await t.sql`INSERT INTO profiles (account_id, type, name) VALUES (${account!.id}, 'human', 'Organizer') RETURNING id`;
  const cohort = await createCohort(db, { name: '기수 eval', timezone: COHORT_TIMEZONE, ownerProfileId: owner!.id as string });
  const scheduled = await replaceMoments(db, cohort.id, cohortMoments.map((m) => ({ title: m.title, speaker: null, startsAt: m.startsAt, endsAt: m.endsAt })));
  if (!scheduled.ok) throw new Error(`schedule refused: ${scheduled.reason}`);
  const momentIds = (await listMoments(db, cohort.id)).map((m) => m.id);

  /* Each person: the reading pipeline, then the cohort. */
  const profileOf = new Map<string, string>();
  const personOf = new Map<string, (typeof people)[number]>();
  const reading: Array<{ id: string; lang: string; readings: number; hit: boolean; activeSignals: number; saves: number; week: string; weekHit: boolean; weekSavesRead: number }> = [];
  for (const person of people) {
    const result = await runPersonaPipeline(t, person, { provider, embeddingClient });
    const [profile] = await t.sql`SELECT p.id FROM profiles p JOIN accounts a ON a.id = p.account_id WHERE a.email = ${`${person.id}@reading-eval.test`}`;
    const profileId = profile!.id as string;
    profileOf.set(person.id, profileId);
    personOf.set(profileId, person);
    let hit = false;
    for (const input of result.readings) {
      const judgement = await judge.judge(input);
      if (judgement.truthHits.includes(person.truths[0]!.id)) hit = true;
    }
    const row = { id: person.id, lang: person.lang, readings: result.readings.length, hit,
      activeSignals: result.signals.filter((s) => s.status === 'active').length, saves: person.saves.length, week: 'none', weekHit: false, weekSavesRead: 0 };
    reading.push(row);

    const joined = await joinCohort(db, { code: cohort.joinCode, profileId, noticeVersion: COHORT_NOTICE_VERSION, locale: person.locale });
    if (!joined.ok) throw new Error(`${person.id} could not join: ${joined.reason}`);
    const ids = (await t.sql`SELECT id, text FROM inspirations WHERE profile_id = ${profileId} ORDER BY created_at, id`).map((row) => ({ id: row.id as string, text: (row.text as string | null) ?? '' }));
    const ordered = [...person.saves.keys()].sort((a, b) => new Date(person.saves[a]!.at).getTime() - new Date(person.saves[b]!.at).getTime());
    for (const [k, index] of ordered.entries()) {
      const id = ids[k]!.id;
      /* The vector every save would have; derivation may already have written it. */
      await t.sql`INSERT INTO inspiration_embeddings (profile_id, inspiration_id, model, input_scope, dimensions, input_hash, embedding)
        SELECT ${profileId}, ${id}, ${FAKE_EMBEDDING_MODEL}, 'personal', 768, ${`eval-${id}`}, ${JSON.stringify(hashEmbedding(ids[k]!.text || person.saves[index]!.at))}::jsonb
        WHERE NOT EXISTS (SELECT 1 FROM inspiration_embeddings WHERE inspiration_id = ${id} AND input_scope = 'personal')`;
      const placement = person.placements[index]!;
      if (placement.placed) await placeInCohort(db, { profileId, inspirationId: id, groupId: cohort.id, momentId: momentIds[placement.moment]! });
    }
    await setPodOptIn(db, { groupId: cohort.id, profileId, city: person.city });

    /* The week's reading (plan F2, audit finding 4): what /week shows, from
       every week save, never from signals. Judged like any reading; it
       counts toward reading accuracy because the student sees it. */
    row.week = await writeWeekReading(t.db as never, provider, { profileId, groupId: cohort.id });
    const week = await readWeekReading(db, profileId, cohort.id);
    if (week) {
      const refs = new Map(ids.map((save, k) => [save.id, `S${k + 1}`]));
      const judged = await judge.judge(buildPersonaJudgeInput(person, { path: 'hunch', text: week.body, citedRefs: week.saves.map((s) => refs.get(s.id) ?? '?') },
        ids.map((save, k) => ({ ref: `S${k + 1}`, at: person.saves[ordered[k]!]!.at, kind: 'note', words: save.text }))));
      row.weekHit = judged.truthHits.includes(person.truths[0]!.id);
      Object.assign(row, { weekBody: week.body });
      row.weekSavesRead = Number((await t.sql`SELECT saves_read FROM week_readings WHERE profile_id = ${profileId} AND group_id = ${cohort.id} ORDER BY written_at DESC LIMIT 1`)[0]?.saves_read ?? 0);
      if (row.weekHit) row.hit = true;
    }
  }

  const talkLines = new Set(cohortMoments.flatMap((m) => [...m.common.ko, ...m.common.en, m.title]).map((line) => line.toLowerCase()));
  const linesOf = new Map<string, string[]>(), keptLines = new Map<string, Set<string>>();
  for (const row of await t.sql`SELECT i.id, i.profile_id, concat_ws('. ', i.text, (SELECT string_agg(concat_ws('. ', a.title, a.enrichment_text), '. ') FROM attachments a WHERE a.inspiration_id = i.id)) AS words
    FROM inspirations i JOIN group_inspirations gi ON gi.inspiration_id = i.id AND gi.profile_id = i.profile_id WHERE gi.group_id = ${cohort.id}`) {
    const lines = String(row.words).split(/\. | \/ |\n/).map((line) => line.replace(/^Words: /, '').trim().toLowerCase()).filter((line) => line.length > 5 && !talkLines.has(line));
    linesOf.set(row.id as string, lines);
    const kept = keptLines.get(row.profile_id as string) ?? new Set<string>();
    for (const line of lines) kept.add(line);
    keptLines.set(row.profile_id as string, kept);
  }

  if (photos) {
    const placed = await t.sql`SELECT i.id, i.profile_id, i.text FROM inspirations i JOIN group_inspirations gi ON gi.inspiration_id = i.id AND gi.profile_id = i.profile_id
      WHERE gi.group_id = ${cohort.id} AND btrim(i.text) <> '' ORDER BY i.profile_id, i.created_at, i.id`;
    for (const [k, row] of placed.entries()) {
      if (parseInt(createHash('sha256').update(`photo:${k}`).digest('hex').slice(0, 8), 16) % 100 >= photos) continue;
      await t.sql`INSERT INTO attachments (profile_id, inspiration_id, type, url, name, content_type, enrichment_status, enrichment_kind, enrichment_text, enrichment_updated_at)
        VALUES (${row.profile_id}, ${row.id}, 'image', 'https://attachments.invalid/slide.png', 'slide.png', 'image/png', 'ready', 'image_description', ${`Words: ${row.text}\nImage: A slide on a screen in a hall.`}, now())`;
      await t.sql`UPDATE inspirations SET text = '' WHERE id = ${row.id}`;
    }
  }

  /* Changing a save's words drops its vector, as it should; the real one is
     then made again from what was read off the photo. So are these.
     `--bilingual` stands in for an embedding that reads meaning across
     languages: the same line in Korean and in English lands on the same words
     before hashing. More generous than a real one: read it as the upper end. */
  const bilingual = args.includes('--bilingual');
  if (photos || bilingual) {
    for (const row of await t.sql`SELECT i.id, i.profile_id, i.created_at, concat_ws('. ', nullif(i.text, ''), (SELECT string_agg(concat_ws('. ', a.title, a.enrichment_text), '. ') FROM attachments a WHERE a.inspiration_id = i.id)) AS words FROM inspirations i`) {
      let words = String(row.words) || String(row.created_at);
      if (bilingual) for (const [ko, en] of TWINS) words = words.replaceAll(ko, en);
      const vector = JSON.stringify(hashEmbedding(words));
      await t.sql`UPDATE inspiration_embeddings SET embedding = ${vector}::jsonb WHERE inspiration_id = ${row.id} AND input_scope = 'personal' AND ${bilingual}`;
      await t.sql`INSERT INTO inspiration_embeddings (profile_id, inspiration_id, model, input_scope, dimensions, input_hash, embedding)
        SELECT ${row.profile_id}, ${row.id}, ${FAKE_EMBEDDING_MODEL}, 'personal', 768, ${`eval-again-${row.id}`}, ${vector}::jsonb
        WHERE NOT EXISTS (SELECT 1 FROM inspiration_embeddings WHERE inspiration_id = ${row.id} AND input_scope = 'personal')`;
    }
  }

  /* Suggestions: everyone shown beside a person's cohort saves. */
  const suggestions = new Map<string, Set<string>>();
  const shown = new Map<string, number>();
  /* Is the name true of THAT save? "Also kept by" is a claim about one save,
     so the named person must have placed one with a line of this one's in it,
     talk's own words aside. Same words only: a translation counts as a miss,
     so this is a floor. Read before `--photos` empties the typed words. */
  let named1 = 0, namedTrue = 0, namedGroup = 0, linesAsked = 0, linesShown = 0;
  for (const person of people) {
    const profileId = profileOf.get(person.id)!;
    const placed = await t.sql`SELECT inspiration_id FROM group_inspirations WHERE profile_id = ${profileId} AND group_id = ${cohort.id}`;
    const named = new Set<string>();
    for (const row of placed) {
      const under = await readWhoElse(db, { inspirationId: row.inspiration_id as string, profileId });
      linesAsked += 1;
      if (under.length) linesShown += 1;
      for (const other of under) {
        named.add(other.profileId);
        named1 += 1;
        if (linesOf.get(row.inspiration_id as string)?.some((line) => keptLines.get(other.profileId)?.has(line))) namedTrue += 1;
        if (personOf.get(other.profileId)?.group === person.group) namedGroup += 1;
      }
    }
    suggestions.set(person.id, named);
    for (const id of named) shown.set(id, (shown.get(id) ?? 0) + 1);
  }
  let pairs = 0, inGroup = 0, covered = 0;
  for (const person of people) {
    const named = [...suggestions.get(person.id)!].map((id) => personOf.get(id)!);
    pairs += named.length;
    const mine = named.filter((other) => other.group === person.group).length;
    inGroup += mine;
    if (mine > 0) covered += 1;
  }
  const appearances = [...people].map((p) => shown.get(profileOf.get(p.id)!) ?? 0).sort((a, b) => a - b);

  /* Meetings during the week: one round an evening for four evenings. A
     meeting happens four times in five. Then each presses: a pair who want
     compatible things says keep talking four times in five, anyone else one
     time in four. This click model is ASSUMED, not measured: the mutual
     share it gives mostly restates meeting precision. */
  const ROUNDS = 4;
  const chance = (key: string) => parseInt(createHash('sha256').update(key).digest('hex').slice(0, 8), 16) / 0x1_0000_0000;
  /* `--principles` (phase 6): the sharers' planted principles are written and
     put in the cohort, each with what it is chosen over, so the principle
     door's own read can be measured below. No matching reads them: every
     number above the principle sections is the default run's. */
  const principleSharers = principlesOn ? people.filter((p) => chance(`principle:${p.id}`) < principles / 100) : [];
  for (const person of principleSharers) {
    const profileId = profileOf.get(person.id)!;
    let words = person.principle;
    if (bilingual) for (const [korean, english] of PRINCIPLE_TWINS) words = words.replaceAll(korean, english);
    const [row] = await t.sql`INSERT INTO principles (profile_id, statement, origin, chosen_over, rank, held_since, created_at)
      VALUES (${profileId}, ${words}, 'minted', ${plantedOver(words)}, 1, now(), now()) RETURNING id, statement_revision`;
    await t.sql`INSERT INTO group_principles (group_id, principle_id, profile_id, statement_revision, consent_version, consent_locale)
      VALUES (${cohort.id}, ${row!.id}, ${profileId}, ${row!.statement_revision}, ${PRINCIPLE_SHARE_CONSENT_VERSION}, 'ko-KR')`;
  }
  for (let round = 0; round < ROUNDS; round += 1) await suggestMeetings(db, cohort.id);
  const meetingPairs = new Map<string, { a: (typeof people)[number]; b: (typeof people)[number] }>();
  for (const person of people) {
    for (const meeting of await readMyMeetings(db, cohort.id, profileOf.get(person.id)!)) {
      meetingPairs.set(meeting.id, { a: person, b: personOf.get(meeting.with.profileId)! });
    }
  }
  let meetingsInGroup = 0;
  for (const [id, { a, b }] of meetingPairs) {
    const together = a.group === b.group;
    if (together) meetingsInGroup += 1;
    const pair = [a.id, b.id].sort().join(':');
    if (chance(`met:${pair}`) >= 0.8) continue;
    for (const who of [a, b]) {
      const yes = chance(`yes:${pair}:${who.id}`) < (together ? 0.8 : 0.25);
      await answerMeeting(db, { groupId: cohort.id, meetingId: id, profileId: profileOf.get(who.id)!, answer: yes ? 'keep_talking' : 'not_now' });
    }
  }
  const totals = await readMeetingTotals(db, cohort.id);
  /* outcome 1's secondaries, as the organizer's console counts them */
  const kept = await readWeekReadingTotals(db, cohort.id);
  const metWithGroup = people.filter((p) => [...meetingPairs.values()].some(({ a, b }) => (a === p || b === p) && a.group === b.group)).length;

  /* Pods: the former over everyone's yes. */
  await proposePods(db, cohort.id);
  const review = await listPodProposals(db, cohort.id);
  const pods = review.proposals.map((proposal) => {
    const groups = proposal.members.map((m) => personOf.get(m.profileId)!.group);
    const counts = new Map<string, number>();
    for (const g of groups) counts.set(g, (counts.get(g) ?? 0) + 1);
    /* the console's why (audit finding 12): does it name the want most of the pod share? */
    const wants = new Map<string, { n: number; markers: string[] }>();
    for (const m of proposal.members) {
      const truth = personOf.get(m.profileId)!.truths[0]!;
      wants.set(truth.id, { n: (wants.get(truth.id)?.n ?? 0) + 1, markers: truth.markers });
    }
    const [top] = [...wants.values()].sort((a, b) => b.n - a.n);
    const why = [...(proposal.why?.words ?? []), ...(proposal.why?.saves.map((s) => s.text) ?? [])].join(' ').normalize('NFKC').toLowerCase();
    const whyNamesWant = Boolean(top?.markers.some((marker) => why.includes(marker.normalize('NFKC').toLowerCase())));
    return { size: groups.length, purity: Math.max(...counts.values()) / groups.length, groups, whyWords: proposal.why?.words ?? [], whyNamesWant };
  });

  /* The pods' steps (plan F5, audit finding 11): every proposal approved as
     proposed, then one step each. A step is grounded when it names a word of
     the want most of its pod share (the judge's truth markers). */
  const seatedPods: Array<{ podId: string; members: string[] }> = [];
  for (const proposal of review.proposals) {
    const decided = await decidePodProposal(db, { groupId: cohort.id, proposalId: proposal.id, decidedBy: owner!.id as string, approve: true });
    if (decided.ok && decided.podGroupId) seatedPods.push({ podId: decided.podGroupId, members: proposal.members.map((m) => m.profileId) });
  }
  const stepRun = await writePodSteps(db, provider, cohort.id);
  let podsWithStep = 0, groundedSteps = 0;
  const stepBodies: string[] = [];
  for (const pod of seatedPods) {
    const step = await readPodStep(db, pod.podId);
    if (!step) continue;
    podsWithStep += 1;
    stepBodies.push(step.body);
    const wants = new Map<string, { n: number; markers: string[] }>();
    for (const id of pod.members) {
      const truth = personOf.get(id)!.truths[0]!;
      wants.set(truth.id, { n: (wants.get(truth.id)?.n ?? 0) + 1, markers: truth.markers });
    }
    const [top] = [...wants.values()].sort((a, b) => b.n - a.n);
    const body = step.body.normalize('NFKC').toLowerCase();
    if (top && top.markers.some((marker) => body.includes(marker.normalize('NFKC').toLowerCase()))) groundedSteps += 1;
  }

  /* PRINCIPLE-ONLY (`--principles`): who a shared principle alone would put
     beside a person. Computed here from the planted statements and the hash
     embedding, the way the affinity reads save vectors: the sharers' mean is
     taken out, then the nearest few (the who-else limit) with any pull at all.
     Nothing is stored and no product code is called. */
  const principleOnly = (() => {
    if (!principlesOn) return null;
    const sharers = people.filter((p) => chance(`principle:${p.id}`) < principles / 100);
    const vectors = new Map(sharers.map((p) => {
      let words = p.principle;
      if (bilingual) for (const [korean, english] of PRINCIPLE_TWINS) words = words.replaceAll(korean, english);
      return [p.id, hashEmbedding(words)] as const;
    }));
    const width = vectors.values().next().value?.length ?? 0;
    const mean = new Array<number>(width).fill(0);
    for (const vector of vectors.values()) for (let i = 0; i < width; i += 1) mean[i]! += vector[i]! / vectors.size;
    const centred = new Map([...vectors].map(([id, vector]) => [id, vector.map((value, i) => value - mean[i]!)] as const));
    const cosine = (a: number[], b: number[]) => {
      let dot = 0, na = 0, nb = 0;
      for (let i = 0; i < a.length; i += 1) { dot += a[i]! * b[i]!; na += a[i]! * a[i]!; nb += b[i]! * b[i]!; }
      return na && nb ? dot / Math.sqrt(na * nb) : 0;
    };
    let shownPairs = 0, sameGroup = 0, withOwn = 0, decoyBesideItsTopic = 0, crossLanguage = 0;
    for (const person of sharers) {
      const near = sharers.filter((other) => other !== person)
        .map((other) => ({ other, score: cosine(centred.get(person.id)!, centred.get(other.id)!) }))
        .filter((row) => row.score > 0)
        .sort((a, b) => b.score - a.score || a.other.id.localeCompare(b.other.id))
        .slice(0, WHO_ELSE_LIMIT);
      const mine = near.filter((row) => row.other.group === person.group).length;
      shownPairs += near.length;
      sameGroup += mine;
      if (mine > 0) withOwn += 1;
      /* the opposite choice, shown as if it were the same one */
      decoyBesideItsTopic += near.filter((row) => row.other.decoy !== person.decoy && row.other.topic === person.topic).length;
      crossLanguage += near.filter((row) => /\p{Script=Hangul}/u.test(row.other.principle) !== /\p{Script=Hangul}/u.test(person.principle)).length;
    }
    const members = sharers.filter((p) => !p.decoy).length;
    return { sharers: sharers.length, members, shownPairs, sameGroup, precision: pct(sameGroup, shownPairs),
      coverage: pct(withOwn, members), withOwn, decoyBesideItsTopic, crossLanguage };
  })();

  /* THE SAME, BY THE PRODUCT (phase 6): the names the principle door puts
     under each sharer's own principle, read through `readSharedPrinciples`.
     It compares the two sides of the choice, words only. */
  const principleSides = await (async () => {
    if (!principlesOn) return null;
    let shownPairs = 0, sameGroup = 0, withOwn = 0, decoyBesideItsTopic = 0, crossLanguage = 0;
    for (const person of principleSharers) {
      const read = await readSharedPrinciples(db, cohort.id, profileOf.get(person.id)!);
      const near = read.mine.flatMap((row) => row.sameWay).map((row) => personOf.get(row.profileId)!);
      const mine = near.filter((other) => other.group === person.group).length;
      shownPairs += near.length;
      sameGroup += mine;
      if (mine > 0) withOwn += 1;
      decoyBesideItsTopic += near.filter((other) => other.decoy !== person.decoy && other.topic === person.topic).length;
      crossLanguage += near.filter((other) => /\p{Script=Hangul}/u.test(other.principle) !== /\p{Script=Hangul}/u.test(person.principle)).length;
    }
    const members = principleSharers.filter((p) => !p.decoy).length;
    return { shownPairs, sameGroup, precision: pct(sameGroup, shownPairs), coverage: pct(withOwn, members), withOwn, members, decoyBesideItsTopic, crossLanguage };
  })();

  const ko = reading.filter((r) => r.lang !== 'en');
  const en = reading.filter((r) => r.lang === 'en');
  const numbers = {
    readingAccuracy: { korean: pct(ko.filter((r) => r.hit).length, ko.length), english: pct(en.filter((r) => r.hit).length, en.length), koreanN: ko.length, englishN: en.length },
    suggestionPrecision: pct(inGroup, pairs),
    podPurity: pods.length ? Math.round((1000 * pods.reduce((s, p) => s + p.purity, 0)) / pods.length) / 10 : 0,
    coverage: pct(covered, people.length),
    trueOfTheSave: pct(namedTrue, named1),
    meetingPrecision: pct(meetingsInGroup, meetingPairs.size),
    meetingCoverage: pct(totals.people, people.length),
    bothKeepTalking: pct(totals.mutual, totals.answered),
  };
  const detail = {
    people: people.length, groups: new Set(people.filter((p) => !p.decoy).map((p) => p.group)).size, decoys: people.filter((p) => p.decoy).length,
    readings: { withAnyReading: reading.filter((r) => r.readings > 0 || r.week === 'written').length, withActiveSignal: reading.filter((r) => r.activeSignals > 0).length,
      week: { written: reading.filter((r) => r.week === 'written').length, hitKorean: pct(ko.filter((r) => r.weekHit).length, ko.length), hitEnglish: pct(en.filter((r) => r.weekHit).length, en.length),
        /* "What has to be true", assumption 1: does the week's reading name the planted want, by the saves it was written from? */
        bySavesRead: SAVES_READ_BUCKETS.map((bucket) => { const of = reading.filter((r) => r.week === 'written' && bucketOf(r.weekSavesRead) === bucket); return { bucket, written: of.length, hit: of.filter((r) => r.weekHit).length }; }),
        noActiveSignal: reading.filter((r) => r.activeSignals === 0).length, noActiveSignalHit: reading.filter((r) => r.activeSignals === 0 && r.weekHit).length } },
    suggestions: { pairs, meanPerPerson: Math.round((10 * pairs) / people.length) / 10, appearancesMin: appearances[0], appearancesMedian: appearances[Math.floor(appearances.length / 2)], appearancesMax: appearances.at(-1), neverShown: appearances.filter((n) => n === 0).length },
    pods: { proposed: pods.length, sizes: pods.map((p) => p.size), unplaced: review.waiting.length,
      steps: { seated: seatedPods.length, withStep: podsWithStep, grounded: groundedSteps, written: stepRun.written, skipped: stepRun.skipped, bodies: stepBodies } },
    meetings: { rounds: ROUNDS, ...totals, inGroup: meetingsInGroup, peopleWhoMetTheirGroup: metWithGroup },
  };
  const report = [
    `# Pretend cohort: ${label}`, '',
    '> A guide, not proof: template people, the fake client and the lexical judge. The real checks are the five Korean-speaking students on January 10 and the cohort itself.', '',
    `People ${detail.people} (${detail.groups} planted groups of five, ${detail.decoys} decoys); talks ${cohortMoments.length}.`, '',
    '| Number | Value |', '| --- | --- |',
    `| Reading accuracy, Korean and mixed (n=${numbers.readingAccuracy.koreanN}) | ${numbers.readingAccuracy.korean}% |`,
    `| Reading accuracy, English (n=${numbers.readingAccuracy.englishN}) | ${numbers.readingAccuracy.english}% |`,
    ...detail.readings.week.bySavesRead.map((b) => `| The week's reading names the planted want, written from ${b.bucket} saves | ${b.written ? `${b.hit} of ${b.written}` : 'none written'} |`),
    `| Suggestion precision | ${numbers.suggestionPrecision}% (${inGroup} of ${pairs}) |`,
    `| Pod purity | ${numbers.podPurity}% over ${pods.length} pods |`,
    `| Coverage | ${numbers.coverage}% (${covered} of ${people.length}) |`,
    `| Names true of the save they stand under (same line kept; a floor) | ${numbers.trueOfTheSave}% (${namedTrue} of ${named1}; ${pct(namedGroup, named1)}% in the group) |`,
    `| Saves that name anyone | ${pct(linesShown, linesAsked)}% (${linesShown} of ${linesAsked}) |`,
    `| Meeting precision (suggested pairs from one planted group) | ${numbers.meetingPrecision}% (${meetingsInGroup} of ${meetingPairs.size}) |`,
    `| Meeting coverage (at least one suggestion) | ${numbers.meetingCoverage}% (${totals.people} of ${people.length}) |`,
    `| Both said keep talking, of meetings that happened (assumed click model) | ${numbers.bothKeepTalking}% (${totals.mutual} of ${totals.answered}) |`, '',
    `Readings: ${detail.readings.withAnyReading} of ${people.length} people got any reading; ${detail.readings.withActiveSignal} had an active signal.`,
    `Week reading: written for ${detail.readings.week.written} of ${people.length}; names the want for ${detail.readings.week.hitKorean}% Korean and mixed, ${detail.readings.week.hitEnglish}% English; with no active signal: ${detail.readings.week.noActiveSignalHit} of ${detail.readings.week.noActiveSignal}.`,
    `Suggestions: ${detail.suggestions.meanPerPerson} people shown per person; times a person is shown to others: min ${detail.suggestions.appearancesMin}, median ${detail.suggestions.appearancesMedian}, max ${detail.suggestions.appearancesMax}; never shown ${detail.suggestions.neverShown}.`,
    `Meetings: ${ROUNDS} rounds, ${totals.suggested} suggested; ${metWithGroup} of ${people.length} people were suggested someone from their own planted group.`,
    `Pods: ${detail.pods.proposed} proposed, sizes ${detail.pods.sizes.join(', ') || 'none'}, ${detail.pods.unplaced} left for the organizer.`,
    `Saves: ${kept.saves} by ${kept.students} students over ${kept.days} days (${Math.round((10 * kept.saves) / Math.max(1, kept.students * kept.days)) / 10} per student per day); WAKA could read ${pct(kept.readSaves, kept.saves)}% (${kept.readSaves} of ${kept.saves}).`,
    `Pod why (console): ${pods.filter((p) => p.whyWords.length).length} of ${pods.length} proposals show shared words; ${pods.filter((p) => p.whyNamesWant).length} name the want most of the pod share.`,
    `Pod steps: ${detail.pods.steps.withStep} of ${detail.pods.steps.seated} approved pods leave with one thing to make; ${detail.pods.steps.grounded} name the want most of their pod share.`, '',
    ...(principleOnly ? [
      '## Principle-only (reported, not used by matching)', '',
      '> Planted principles and the hash embedding, which reads words: the same choice in other words scores low, the opposite choice in the same words scores high. No number above reads a principle.', '',
      '| Number | Value |', '| --- | --- |',
      `| People taken to have shared a principle | ${principleOnly.sharers} of ${people.length} |`,
      `| Principle-only precision (nearest ${WHO_ELSE_LIMIT} by the principle alone, from the planted group) | ${principleOnly.precision}% (${principleOnly.sameGroup} of ${principleOnly.shownPairs}) |`,
      `| Principle-only coverage (group members with at least one of their own group) | ${principleOnly.coverage}% (${principleOnly.withOwn} of ${principleOnly.members}) |`,
      `| The opposite choice shown as the same one (a decoy beside its topic's group, either way) | ${principleOnly.decoyBesideItsTopic} of ${principleOnly.shownPairs} |`,
      `| Shown across languages | ${principleOnly.crossLanguage} of ${principleOnly.shownPairs} |`, '',
      ...(principleSides ? [
        '## By the two sides of the choice (the product\'s read, phase 6)', '',
        '> The names the principle door puts under a sharer\'s own principle: chosen side against chosen side, passed-over against passed-over, words only. Matching does not read it: as a term of the affinity it moved neither meetings nor pods and was taken back out.', '',
        '| | |', '| --- | --- |',
        `| Precision (names under a principle, from the planted group) | ${principleSides.precision}% (${principleSides.sameGroup} of ${principleSides.shownPairs}) |`,
        `| Coverage (group members with at least one of their own group) | ${principleSides.coverage}% (${principleSides.withOwn} of ${principleSides.members}) |`,
        `| The opposite choice shown as the same one | ${principleSides.decoyBesideItsTopic} of ${principleSides.shownPairs} |`,
        `| Shown across languages | ${principleSides.crossLanguage} of ${principleSides.shownPairs} |`, '',
      ] : []),
    ] : []),
  ].join('\n');
  const out = resolve(flag('out') ?? 'work/cohort-eval');
  mkdirSync(out, { recursive: true });
  writeFileSync(resolve(out, `${label}.md`), report);
  writeFileSync(resolve(out, `${label}.json`), JSON.stringify({ label, numbers, detail, reading, pods, ...(principleOnly ? { principleOnly } : {}), ...(principleSides ? { principleSides } : {}) }, null, 2));
  process.stdout.write(`${report}\nreport: ${resolve(out, `${label}.md`)}\n`);
} finally {
  await t.cleanup();
}
