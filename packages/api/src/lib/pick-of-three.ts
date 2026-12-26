/**
 * ═══ PICK YOUR OWN OF THREE (founder, 2026-12-26: "idk why we're having
 * such a hard time making wow-inducing top of minds") ═══════════════════════
 *
 * People call a kind, general sentence "true of me" about as readily as a
 * real one, so a "true" proves nothing. What a general sentence cannot do is
 * be picked out: shown three lines, one written from this person's saves and
 * two written the same way for somebody else, can the person say which is
 * theirs? Then, about their real line only, one more thing: true and I knew
 * it, true and I hadn't seen it, or not true.
 *
 * This is a TEST TOOL ON PAPER, not a screen. The founder has not decided
 * whether a three-card pick belongs in the app, so nothing here is served
 * to anyone and nothing is written to the database.
 *
 *   SHEETS  one printable page pair per person: three lines in a seeded
 *           random order and the pick; then, on a page handed over only
 *           after the pick, the real line and the three-way answer.
 *   KEY     which position was the real one, per random code. Written only
 *           where the tester says. The one file that ties a code to a
 *           person.
 *   READ-OUT counts against the bars, with the exact chance of doing that
 *           well by guessing. Never a line's words.
 *
 * FOILS are nobody's by default (`pick-of-three-foils.ts`, and the eval
 * fixtures the script adds). Another real participant's line is used only
 * when the caller says so (`fromParticipants`), which the script puts
 * behind a flag with a consent warning: the founder has not ruled on it.
 *
 * The bars are the research report's ("Top of mind wow best practices",
 * "What to measure in January"): at least 4 of 5 for the five-person test;
 * for a cohort, a pick rate of at least 50%, at least 25% "true and hadn't
 * seen it", at most 10% "not true". The cohort bars are proposals with no
 * published norm behind them.
 */
import { and, eq, inArray } from 'drizzle-orm';

import { groupMembers, profiles } from '../db/index.js';
import { getLiveTopOfMind } from '../routes/top-of-mind.js';
import { MOMENT_FLOOR } from './cohort-baseline.js';
import { normalizeSupportedLocale, type SupportedLocale } from './locales.js';
import { binomialTailP } from './seen-evaluation.js';
import { readingMatchesLocale } from './top-of-mind-quality.js';

/** One real line among three. */
export const PICK_CHANCE = 1 / 3;
/** The five-person test: at least this many of five pick their own. */
export const PICK_FIVE_BAR = 4;
/** A small test passes when guessing would do as well at most this often.
 * For five people this gives `PICK_FIVE_BAR`: 4 or more of 5 by guessing
 * is 11/243, about 4.5%. */
export const PICK_SMALL_ALPHA = 0.05;
/** Cohort bars: proposals, to be tuned on WAKA's own results. */
export const PICK_COHORT_RATE_BAR = 0.5;
export const PICK_COHORT_FRESH_BAR = 0.25;
export const PICK_COHORT_NOT_TRUE_MAX = 0.1;
/** Responders the research report works out are needed to tell a true 50%
 * pick rate from guessing (its own arithmetic, unchecked here). */
export const PICK_COHORT_RESPONDERS_NEEDED = 51;
/** A foil's length must be at least this share of the real line's, and the
 * other way round: a line twice as long as its neighbours gives itself away. */
export const FOIL_LENGTH_RATIO = 0.6;
/** The cohort read-out shows nothing below this many people (`MOMENT_FLOOR`). */
export const PICK_FLOOR = MOMENT_FLOOR;

export type FoilSource = 'pretend' | 'participant';
export interface Foil { id: string; locale: SupportedLocale; line: string; source: FoilSource; profileId?: string }
/** A person and the line they are served today; null when they have none. */
export interface OwnLine { profileId: string; locale: SupportedLocale; line: string | null }

export type PickPosition = 1 | 2 | 3;
export interface PickSheet { code: string; locale: SupportedLocale; lines: [string, string, string]; own: string }
export interface PickKeyPerson {
  code: string; profileId: string; locale: SupportedLocale; own: PickPosition;
  foils: Array<{ position: PickPosition; source: FoilSource; id: string }>;
}
export interface PickKey {
  tool: 'pick-of-three'; version: 1; seed: string; foilsFromParticipants: boolean;
  people: PickKeyPerson[];
  /** People given who got no sheet, and why. */
  skipped: Array<{ profileId: string; reason: 'no line' }>;
}

/* ─── Seeded chance ─────────────────────────────────────────────────────── */

/** A repeatable stream of numbers in [0, 1) from a seed string. */
export function seededRandom(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i += 1) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let state = h >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffled<T>(items: readonly T[], random: () => number): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

/** No I, L, O, 0 or 1: a code is read aloud and typed by hand. */
const CODE_LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 4;
function nextCode(random: () => number, taken: Set<string>): string {
  for (;;) {
    let code = '';
    for (let i = 0; i < CODE_LENGTH; i += 1) code += CODE_LETTERS[Math.floor(random() * CODE_LETTERS.length)];
    if (!taken.has(code)) { taken.add(code); return code; }
  }
}

/* ─── Choosing foils ────────────────────────────────────────────────────── */

/** The language a line is written in, whatever its owner's setting says. */
export function lineLanguage(line: string): SupportedLocale {
  return readingMatchesLocale(line, 'ko-KR') ? 'ko-KR' : 'en-US';
}

/** Korean is measured in letters, English in words, as the lead's own limits are. */
export function lineLength(line: string, language: SupportedLocale): number {
  return language === 'ko-KR'
    ? (line.match(/[\p{L}\p{N}]/gu)?.length ?? 0)
    : line.trim().split(/\s+/).filter(Boolean).length;
}

/** How many sentences a line is: a one-sentence line among two-sentence
 * neighbours is told apart by its form alone. */
export function sentenceCount(line: string): number {
  return Math.max(1, line.match(/[.!?。]+(?=\s|$)/g)?.length ?? 0);
}

const sameWords = (line: string) => line.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

export class FoilShortage extends Error {
  constructor(readonly profileId: string, readonly language: SupportedLocale, readonly usable: number) {
    super(`Only ${usable} usable foil(s) for profile ${profileId}: two are needed in ${language}, with as many sentences as their line and close to its length. `
      + 'No sheets were made. Add lines about no real person with --foil-file.');
    this.name = 'FoilShortage';
  }
}

/**
 * Two foils for one line: the same language as the line itself, as many
 * sentences, close to it in length, not the same words. `pools` are tried in order, each in seeded
 * random order, so a later pool only fills what an earlier one could not.
 */
export function chooseFoils(own: { profileId: string; line: string }, pools: ReadonlyArray<readonly Foil[]>, random: () => number): [Foil, Foil] {
  const language = lineLanguage(own.line);
  const length = lineLength(own.line, language);
  const sentences = sentenceCount(own.line);
  const seen = new Set([sameWords(own.line)]);
  const chosen: Foil[] = [];
  let usable = 0;
  for (const pool of pools) {
    for (const foil of shuffled(pool, random)) {
      if (foil.profileId === own.profileId) continue;
      if (foil.locale !== language || lineLanguage(foil.line) !== language) continue;
      if (sentenceCount(foil.line) !== sentences) continue;
      const other = lineLength(foil.line, language);
      if (!length || !other || Math.min(length, other) / Math.max(length, other) < FOIL_LENGTH_RATIO) continue;
      const words = sameWords(foil.line);
      if (seen.has(words)) continue;
      seen.add(words);
      usable += 1;
      if (chosen.length < 2) chosen.push(foil);
    }
  }
  if (chosen.length < 2) throw new FoilShortage(own.profileId, language, usable);
  return [chosen[0]!, chosen[1]!];
}

/**
 * Every sheet and the key, from the people's lines. Deterministic for a
 * seed. Throws `FoilShortage` before anything is returned when one person
 * cannot be given two foils: a sheet with a weak foil measures nothing.
 */
export function buildPickSheets(input: {
  lines: readonly OwnLine[]; pretend: readonly Foil[]; seed: string; fromParticipants?: boolean;
}): { sheets: PickSheet[]; key: PickKey } {
  if (input.pretend.some((foil) => foil.source !== 'pretend' || foil.profileId)) throw new Error('the pretend pool may hold only lines about no real person');
  const random = seededRandom(input.seed);
  const people = [...input.lines].sort((a, b) => a.profileId.localeCompare(b.profileId));
  const taken = new Set<string>();
  const coded = people.map((person) => ({ ...person, line: person.line?.trim() || null, code: nextCode(random, taken) }));
  const withLine = coded.filter((person): person is typeof person & { line: string } => person.line !== null);
  const others: Foil[] = input.fromParticipants
    ? withLine.map((person) => ({ id: `participant/${person.code}`, locale: lineLanguage(person.line), line: person.line, source: 'participant', profileId: person.profileId }))
    : [];
  const sheets: PickSheet[] = [];
  const key: PickKey = { tool: 'pick-of-three', version: 1, seed: input.seed, foilsFromParticipants: Boolean(input.fromParticipants), people: [], skipped: [] };
  for (const person of coded) {
    if (person.line === null) { key.skipped.push({ profileId: person.profileId, reason: 'no line' }); continue; }
    const foils = chooseFoils({ profileId: person.profileId, line: person.line }, [others, input.pretend], random);
    const order = shuffled<{ line: string; foil: Foil | null }>([{ line: person.line, foil: null }, ...foils.map((foil) => ({ line: foil.line, foil }))], random);
    sheets.push({ code: person.code, locale: person.locale, lines: [order[0]!.line, order[1]!.line, order[2]!.line], own: person.line });
    key.people.push({
      code: person.code, profileId: person.profileId, locale: person.locale,
      own: (order.findIndex((slot) => slot.foil === null) + 1) as PickPosition,
      foils: order.flatMap((slot, index) => (slot.foil ? [{ position: (index + 1) as PickPosition, source: slot.foil.source, id: slot.foil.id }] : [])),
    });
  }
  /* Sheets leave in code order, so the order of a printed stack says
     nothing about who is who. */
  sheets.sort((a, b) => a.code.localeCompare(b.code));
  key.people.sort((a, b) => a.code.localeCompare(b.code));
  return { sheets, key };
}

/* ─── The sheet ─────────────────────────────────────────────────────────── */

const SHEET_WORDS: Record<SupportedLocale, { lang: string; ask: string; reveal: string; knew: string; fresh: string; notTrue: string }> = {
  'en-US': {
    lang: 'en',
    ask: 'One of these three was written from what you saved. Which one is yours?',
    reveal: 'This one was written from what you saved.',
    knew: 'True, and I knew this',
    fresh: 'True, and I hadn’t seen this',
    notTrue: 'Not me',
  },
  'ko-KR': {
    lang: 'ko',
    ask: '셋 중 하나만 내가 저장한 것에서 나온 문장이에요. 어느 것이 내 것인가요?',
    reveal: '이 문장이 내가 저장한 것에서 나왔어요.',
    knew: '맞아요, 알던 거예요',
    fresh: '맞아요, 처음 알았어요',
    notTrue: '저랑은 달라요',
  },
};

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

const SHEET_STYLE = `
  @page { size: A4; margin: 24mm; }
  body { margin: 0; color: #000; background: #fff; font-family: -apple-system, "Apple SD Gothic Neo", "Noto Sans KR", "Malgun Gothic", system-ui, sans-serif; word-break: keep-all; overflow-wrap: break-word; }
  section { page-break-after: always; break-after: page; min-height: 240mm; position: relative; }
  .code { position: absolute; top: 0; right: 0; font: 12pt ui-monospace, Menlo, monospace; letter-spacing: 0.1em; }
  h1 { font-size: 15pt; font-weight: 600; line-height: 1.5; margin: 0; padding: 22mm 30mm 12mm 0; }
  ol, ul { list-style: none; margin: 0; padding: 0; }
  li { display: flex; gap: 8mm; align-items: flex-start; padding: 9mm 0; border-top: 0.3mm solid #000; font-size: 15pt; line-height: 1.6; }
  .box { flex: none; width: 7mm; height: 7mm; border: 0.4mm solid #000; margin-top: 1.2mm; }
  .n { flex: none; width: 6mm; font-variant-numeric: tabular-nums; }
  blockquote { margin: 0 0 14mm; font-size: 17pt; line-height: 1.6; }
`;

const sheetSections = (sheet: PickSheet): string => {
  const words = SHEET_WORDS[sheet.locale];
  const code = `<p class="code">${escapeHtml(sheet.code)}</p>`;
  const lines = sheet.lines.map((line, index) => `<li><span class="box"></span><span class="n">${index + 1}</span><span>${escapeHtml(line)}</span></li>`).join('\n');
  const answers = [words.knew, words.fresh, words.notTrue].map((answer) => `<li><span class="box"></span><span>${escapeHtml(answer)}</span></li>`).join('\n');
  return `<section lang="${words.lang}" data-page="pick">\n${code}\n<h1>${escapeHtml(words.ask)}</h1>\n<ol>\n${lines}\n</ol>\n</section>\n`
    + `<section lang="${words.lang}" data-page="after">\n${code}\n<h1>${escapeHtml(words.reveal)}</h1>\n<blockquote>${escapeHtml(sheet.own)}</blockquote>\n<ul>\n${answers}\n</ul>\n</section>\n`;
};

/** One or more people's sheets as one printable page set: two pages each,
 * the pick, then the page handed over only after the pick. A code, never a
 * name, an address or an id. */
export function renderPickSheets(sheets: readonly PickSheet[]): string {
  const lang = sheets.length && sheets.every((sheet) => sheet.locale === 'ko-KR') ? 'ko' : 'en';
  return `<!doctype html>\n<html lang="${lang}">\n<head>\n<meta charset="utf-8">\n<title>${escapeHtml(sheets.map((sheet) => sheet.code).join(' '))}</title>\n<style>${SHEET_STYLE}</style>\n</head>\n<body>\n${sheets.map(sheetSections).join('')}</body>\n</html>\n`;
}

/** The file the tester fills in: codes only. */
export function resultsTemplate(key: PickKey): string {
  return `code,picked,answer\n${key.people.map((person) => `${person.code},,`).join('\n')}\n`;
}

/* ─── The filled-in results and the read-out ────────────────────────────── */

export type PickAnswer = 'knew' | 'new' | 'not_true';
export const PICK_ANSWERS: readonly PickAnswer[] = ['knew', 'new', 'not_true'];
export interface PickResult { code: string; picked: PickPosition | null; answer: PickAnswer | null }

/** `code,picked,answer`: picked is 1, 2 or 3; answer is knew, new or
 * not_true. A blank cell is a person who did not answer that part. */
export function readPickResults(csv: string): PickResult[] {
  const rows = csv.trim().split(/\r?\n/).map((line) => line.split(',').map((cell) => cell.trim()));
  const [head, ...body] = rows;
  if (!head || head.join(',') !== 'code,picked,answer') throw new Error('results need a header: code,picked,answer');
  const seen = new Set<string>();
  return body.filter((row) => row.some(Boolean)).map((row, index) => {
    const where = `line ${index + 2}`;
    const [code = '', picked = '', answer = ''] = row;
    if (!code) throw new Error(`${where}: no code`);
    const upper = code.toUpperCase();
    if (seen.has(upper)) throw new Error(`${where}: code ${upper} appears twice`);
    seen.add(upper);
    if (picked && !['1', '2', '3'].includes(picked)) throw new Error(`${where}: picked must be 1, 2 or 3, or blank`);
    if (answer && !(PICK_ANSWERS as readonly string[]).includes(answer)) throw new Error(`${where}: answer must be knew, new or not_true, or blank`);
    return { code: upper, picked: picked ? (Number(picked) as PickPosition) : null, answer: (answer || null) as PickAnswer | null };
  });
}

export interface PickReadout {
  /** Sheets the key holds. */
  handedOut: number;
  /** People who picked a line; the denominator of the pick rate. */
  picked: number;
  ownPicked: number;
  /** P(X >= ownPicked) when everyone guesses: the exact upper tail at 1 in 3. */
  byChance: number;
  /** People who answered about their real line; the denominator of the three shares. */
  answered: number;
  knew: number;
  fresh: number;
  notTrue: number;
}

/** The key file, checked for its shape before anything is counted. */
export function readPickKey(json: string): PickKey {
  const key = JSON.parse(json) as Partial<PickKey>;
  if (key.tool !== 'pick-of-three' || key.version !== 1 || !Array.isArray(key.people)
    || key.people.some((person) => typeof person?.code !== 'string' || ![1, 2, 3].includes(person.own))) {
    throw new Error('this is not a pick-of-three key file');
  }
  return key as PickKey;
}

export function pickReadout(key: PickKey, results: readonly PickResult[]): PickReadout {
  const byCode = new Map(key.people.map((person) => [person.code, person]));
  const unknown = results.filter((row) => !byCode.has(row.code));
  if (unknown.length) throw new Error(`${unknown.length} code(s) in the results are not in this key: ${unknown.map((row) => row.code).join(', ')}`);
  const picks = results.filter((row) => row.picked !== null);
  const ownPicked = picks.filter((row) => byCode.get(row.code)!.own === row.picked).length;
  const count = (answer: PickAnswer) => results.filter((row) => row.answer === answer).length;
  return {
    handedOut: key.people.length, picked: picks.length, ownPicked, byChance: binomialTailP(ownPicked, picks.length, PICK_CHANCE),
    answered: results.filter((row) => row.answer !== null).length, knew: count('knew'), fresh: count('new'), notTrue: count('not_true'),
  };
}

/** The fewest of `people` who must pick their own for guessing to do as
 * well at most `PICK_SMALL_ALPHA` of the time; null when even all of them
 * would not be enough. Five people: 4. */
export function smallTestBar(people: number): number | null {
  for (let hits = 0; hits <= people; hits += 1) {
    if (binomialTailP(hits, people, PICK_CHANCE) <= PICK_SMALL_ALPHA) return hits;
  }
  return null;
}

const percent = (value: number, digits = 0) => `${(value * 100).toFixed(digits)}%`;
const chanceText = (p: number) => (p < 0.001 ? 'less than 0.1%' : percent(p, 1));
const met = (ok: boolean) => (ok ? 'Met' : 'Not met');

/**
 * The read-out as markdown. Counts and shares only: no line, no code, no id.
 *
 * `cohort` applies the small-number floor: fewer than `PICK_FLOOR` people
 * shows nothing, and when any part of a split holds one to four people the
 * counts of every part are held back (so none can be worked out by taking
 * away) and only "met" or "not met" is printed for its bar.
 */
export function renderPickReadout(r: PickReadout, opts: { cohort?: boolean } = {}): string {
  const lines = ['# Pick your own of three', ''];
  const share = (part: number, whole: number) => (whole ? part / whole : 0);
  if (opts.cohort) {
    if (r.picked < PICK_FLOOR) return `${lines.join('\n')}\nFewer than ${PICK_FLOOR} people picked: nothing is shown.\n`;
    const small = (count: number) => count > 0 && count < PICK_FLOOR;
    const rate = share(r.ownPicked, r.picked);
    lines.push(`Sheets ${r.handedOut}; people who picked ${r.picked}.`, '', '## Which one is yours', '');
    if (small(r.ownPicked) || small(r.picked - r.ownPicked)) {
      lines.push(`Counts held back: one part holds fewer than ${PICK_FLOOR} people.`);
    } else {
      lines.push(`Picked their own: ${r.ownPicked} of ${r.picked} (${percent(rate)}). Guessing gives 1 in 3.`,
        `By guessing alone, ${r.ownPicked} or more of ${r.picked} happens ${chanceText(r.byChance)} of the time.`);
    }
    lines.push(`Bar: at least ${percent(PICK_COHORT_RATE_BAR)} pick their own. ${met(rate >= PICK_COHORT_RATE_BAR)}.`);
    if (r.picked < PICK_COHORT_RESPONDERS_NEEDED) {
      lines.push(`With ${r.picked} people this is a guide: about ${PICK_COHORT_RESPONDERS_NEEDED} are needed to tell a true ${percent(PICK_COHORT_RATE_BAR)} from guessing.`);
    }
    lines.push('', '## About their real line', '');
    if (r.answered < PICK_FLOOR) {
      lines.push(`Fewer than ${PICK_FLOOR} people answered: nothing is shown.`);
    } else {
      const fresh = share(r.fresh, r.answered), notTrue = share(r.notTrue, r.answered);
      lines.push(`Answered: ${r.answered}.`);
      if ([r.knew, r.fresh, r.notTrue].some(small)) {
        lines.push(`Counts held back: one answer was given by fewer than ${PICK_FLOOR} people.`);
      } else {
        lines.push(`True and knew it: ${r.knew} (${percent(share(r.knew, r.answered))}). True and hadn't seen it: ${r.fresh} (${percent(fresh)}). Not true: ${r.notTrue} (${percent(notTrue)}).`);
      }
      lines.push(`Bar: at least ${percent(PICK_COHORT_FRESH_BAR)} "true and hadn't seen it". ${met(fresh >= PICK_COHORT_FRESH_BAR)}.`,
        `Bar: at most ${percent(PICK_COHORT_NOT_TRUE_MAX)} "not true". ${met(notTrue <= PICK_COHORT_NOT_TRUE_MAX)}.`);
    }
    lines.push('', 'The three cohort bars are proposals with no published norm behind them. "True and knew it" is not a pass: a kind, general line earns it too.');
    return `${lines.join('\n')}\n`;
  }
  const bar = smallTestBar(r.picked);
  lines.push(`Sheets ${r.handedOut}; people who picked ${r.picked}.`, '', '## Which one is yours', '');
  if (!r.picked) {
    lines.push('Nobody picked: nothing to read.');
  } else {
    lines.push(`Picked their own: ${r.ownPicked} of ${r.picked}.`,
      `By guessing alone (1 in 3), ${r.ownPicked} or more of ${r.picked} happens ${chanceText(r.byChance)} of the time.`,
      bar === null
        ? `Bar: none. With ${r.picked} ${r.picked === 1 ? 'person' : 'people'}, even all of them picking their own happens by guessing more than ${percent(PICK_SMALL_ALPHA)} of the time. Test more people.`
        : `Bar: at least ${bar} of ${r.picked}${r.picked === 5 && bar === PICK_FIVE_BAR ? '' : ` (the fewest that guessing reaches at most ${percent(PICK_SMALL_ALPHA)} of the time; the bar for five people is ${PICK_FIVE_BAR} of 5)`}. ${met(r.ownPicked >= bar)}.`,
      '', `| Pick their own | By guessing, this many or more |`, '|---|---|');
    for (let hits = r.picked; hits >= 0; hits -= 1) lines.push(`| ${hits} of ${r.picked} | ${chanceText(binomialTailP(hits, r.picked, PICK_CHANCE))} |`);
  }
  lines.push('', '## About their real line', '',
    `Answered: ${r.answered}. True and knew it: ${r.knew}. True and hadn't seen it: ${r.fresh}. Not true: ${r.notTrue}.`,
    '', `This many people cannot give a rate. They pass or fail the bar above, and each "knew it" and "not true" is worth a look at the line it was about. "True and knew it" is not a pass: a kind, general line earns it too.`);
  return `${lines.join('\n')}\n`;
}

/* ─── The database read ─────────────────────────────────────────────────── */

/** The database handle the app's own reading read takes. */
type ReadingDb = Parameters<typeof getLiveTopOfMind>[0];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The lead as home shows it: not dismissed, a pinned line first, else the first. */
export function leadOf(reading: { entries: Array<{ body: string; pinned: boolean; dismissed: boolean; sortOrder: number }> } | null): string | null {
  const lead = [...(reading?.entries ?? [])].filter((entry) => !entry.dismissed)
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.sortOrder - b.sortOrder)[0];
  return lead?.body.trim() || null;
}

/**
 * Each given person's reading language and the line they are served today.
 * Reads only: the people asked for (or one group's members, never its
 * owner), and for each the same read-only read their own phone makes
 * (`getLiveTopOfMind`), so a line the app is holding back is not printed.
 * Nobody else's row is read. That read also loads the person's own saves
 * under the line, as the app does; this tool keeps and prints none of them.
 */
export async function readOwnLines(db: ReadingDb, who: { profileIds: readonly string[] } | { groupId: string }): Promise<OwnLine[]> {
  const ids = 'profileIds' in who ? [...new Set(who.profileIds.map((id) => id.toLowerCase()))] : null;
  if (ids) {
    if (!ids.length) throw new Error('no profile was given');
    const bad = ids.filter((id) => !UUID.test(id));
    if (bad.length) throw new Error(`${bad.length} of the given profiles are not uuids`);
  } else if (!UUID.test((who as { groupId: string }).groupId)) {
    throw new Error('the group must be a uuid');
  }
  const people = await db.select({ id: profiles.id, locale: profiles.preferredLocale }).from(profiles)
    .where(and(eq(profiles.type, 'human'), ids
      ? inArray(profiles.id, ids)
      : inArray(profiles.id, db.select({ id: groupMembers.profileId }).from(groupMembers)
        .where(and(eq(groupMembers.groupId, (who as { groupId: string }).groupId), eq(groupMembers.role, 'member'))))));
  if (ids && people.length !== ids.length) throw new Error(`${ids.length - people.length} of the given profiles are not people in this database`);
  const lines: OwnLine[] = [];
  for (const person of people) {
    lines.push({ profileId: person.id, locale: normalizeSupportedLocale(person.locale), line: leadOf(await getLiveTopOfMind(db, { profileId: person.id })) });
  }
  return lines;
}
