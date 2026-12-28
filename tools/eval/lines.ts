/**
 * PACKETS FOR JUDGING LINES WITHOUT A PAID CALL (docs/goals/lines-worth-reading.md).
 *
 *     npx tsx tools/eval/lines.ts <step> <dev|held|dev2|held2> --dir=/abs/work/dir
 *
 * Steps, in order. Each writes text files a reader answers by hand (or a
 * stand-in reader does); nothing here opens a network connection or a
 * database, and no key is read.
 *   index    what each person's patterns are, and which saves sit close
 *   write    the exact instruction and material the code sends, per line type
 *   judge    the written lines, shuffled and unlabelled, beside the saves
 *   score    the judges' answers, as pass rates and agreement
 *
 * THE WRITER HERE IS A STAND-IN, never the production model, so a rate from
 * this tool says which instruction is better, not how good production is.
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';

import { DEV_PEOPLE, HELD_OUT_PEOPLE, ROUND_TWO_DEV, type LinePerson } from '../../packages/api/test/fixtures/lines-people/index.js';
import { ROUND_TWO_HELD_OUT } from '../../packages/api/test/fixtures/lines-people/round-two.js';
import { saveWords, type PersonaSave } from '../../packages/api/test/fixtures/wow-personas/index.js';
import { renderSaveMaterial, saveSourceTexts, type SaveMaterial } from '../../packages/api/src/lib/save-material.js';
import { scoreCollision, COLLISION_MAX_COSINE, COLLISION_MIN_COSINE, COLLISION_SAVE_CHARS } from '../../packages/api/src/lib/lead-collision.js';
import { buildConversationOpenerRequest, buildHunchRequest, buildSaveReactionRequest, buildTonightLineRequest, buildTopOfMindSynthesisRequest } from '../../packages/api/src/queue/gemini.js';
import type { TopOfMindSynthesisInput } from '../../packages/api/src/lib/model-provider.js';

export const args = process.argv.slice(2);
export const flag = (name: string) => args.find(arg => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
export const DIR = resolve(flag('dir') ?? 'work/lines-eval');
export const PACKETS = resolve(DIR, 'packets');
export const ANSWERS = resolve(DIR, 'answers');
mkdirSync(PACKETS, { recursive: true }); mkdirSync(ANSWERS, { recursive: true }); mkdirSync(resolve(DIR, 'cases'), { recursive: true });

export const peopleOf = (set: string): readonly LinePerson[] => ({ held: HELD_OUT_PEOPLE, dev2: ROUND_TWO_DEV, held2: ROUND_TWO_HELD_OUT } as Record<string, readonly LinePerson[]>)[set] ?? DEV_PEOPLE;
export const refOf = (index: number) => `S${index + 1}`;
export function materialOf(save: PersonaSave, id: string): SaveMaterial {
  const typed = save.kind === 'note' || save.kind === 'onboarding' ? save.text : save.text ?? '';
  const base = { id, createdAt: new Date(save.at), kind: (save.kind === 'screenshot' ? 'image' : save.kind === 'voice' ? 'audio' : save.kind === 'link' ? 'link' : 'note') as SaveMaterial['kind'],
    text: typed, prompt: save.kind === 'onboarding' ? save.question : null, reflections: [] };
  const attachment = (type: 'image' | 'link' | 'audio', text: string, title: string | null = null, hostname: string | null = null) => ({ type, text, title, hostname, name: null });
  return { ...base, attachments: save.kind === 'screenshot' ? [attachment('image', `Words: ${save.words}\nImage: ${save.scene}`)]
    : save.kind === 'link' ? [attachment('link', `${save.title}\n\n${save.excerpt}`, save.title, new URL(save.url).hostname)]
    : save.kind === 'voice' ? [attachment('audio', save.transcript)] : [] };
}
export const savesBlock = (person: LinePerson, chars = 700) => person.saves.map((save, index) => `[${refOf(index)}] ${renderSaveMaterial(materialOf(save, refOf(index)), chars)}`).join('\n\n');
export const readAnswer = <T>(name: string): T => JSON.parse(readFileSync(resolve(ANSWERS, name), 'utf8')) as T;
export const packet = (name: string, body: string) => { const path = resolve(PACKETS, name); writeFileSync(path, body); console.log(path, Math.round(body.length / 1000) + 'k'); };
export { saveWords, existsSync, resolve };

if (args[0] === 'index') {
  const set = args[1]!;
  packet(`0-index-${set}.md`, `You are indexing what ${peopleOf(set).length} invented people saved. Do two things for each person. Use only the saves below. Do not open any other file.

1. patterns: 4 to 8 short patterns their saves show (3 to 5 when they have fewer than 10 saves). Each is one plain English sentence of at most 16 words about what this person keeps returning to, in the third person without a name, and the refs of every save that shows it (one to six refs; at least two patterns must rest on two or more saves). Every save should be under at least one pattern.
2. near: 4 to 8 pairs of saves that are related in meaning but do not say the same thing, the pairs a search by meaning would put near each other. Not near-duplicates, not unrelated. Prefer pairs saved on different days.

Write ONLY this JSON to ${resolve(ANSWERS, `0-index-${set}.json`)}:
{"<person id>":{"patterns":[{"statement":"...","saves":["S1","S4"]}],"near":[["S1","S4"]]}}

` + peopleOf(set).map(person => `# person ${person.id}\n\n${savesBlock(person, 500)}`).join('\n\n\n'));
}

// ---------------------------------------------------------------------------
// write: the requests the code sends today, two people to a packet
// ---------------------------------------------------------------------------

export interface Index { patterns: Array<{ statement: string; saves: string[] }>; near: Array<[string, string]> }
const DAY = 86_400_000;
type Request = ReturnType<typeof buildTopOfMindSynthesisRequest>;
const systemOf = (request: Request) => request.systemInstruction!.parts.map(part => part.text).join('');
const userOf = (request: Request) => request.contents.flatMap(row => row.parts.map(part => (part as { text?: string }).text ?? '')).join('');

/** The pair code would choose: the stand-in reader's near pairs are the ones
 * inside the closeness band (at its middle), and the code's own score decides. */
export function pairOf(person: LinePerson, index: Index): { ids: [string, string]; signals: string[] } | null {
  const at = (ref: string) => new Date(person.saves[Number(ref.slice(1)) - 1]!.at).getTime();
  const holding = (ref: string) => index.patterns.flatMap((row, n) => row.saves.includes(ref) ? [`G${n + 1}`] : []);
  const rows = index.near.filter(([a, b]) => holding(a).length && holding(b).length && Math.abs(at(a) - at(b)) > 30 * 60_000).map(([a, b]) => ({ a, b,
    score: scoreCollision({ similarity: (COLLISION_MIN_COSINE + COLLISION_MAX_COSINE) / 2, daysApart: Math.abs(at(a) - at(b)) / DAY,
      sharedSignal: holding(a).some(id => holding(b).includes(id)), usedSaves: 0 }), newest: Math.max(at(a), at(b)) }))
    .sort((x, y) => y.score - x.score || y.newest - x.newest);
  const best = rows[0];
  if (!best) return null;
  const ids = (at(best.a) <= at(best.b) ? [best.a, best.b] : [best.b, best.a]) as [string, string];
  return { ids, signals: [...new Set([holding(ids[0])[0]!, holding(ids[1])[0]!])] };
}
export function synthesisInput(person: LinePerson, index: Index): TopOfMindSynthesisInput {
  const at = (ref: string) => new Date(person.saves[Number(ref.slice(1)) - 1]!.at);
  const saves = person.saves.map((save, n) => ({ id: refOf(n), savedAt: new Date(save.at), signalIds: index.patterns.flatMap((row, g) => row.saves.includes(refOf(n)) ? [`G${g + 1}`] : []),
    material: renderSaveMaterial(materialOf(save, refOf(n)), 400) })).filter(row => row.signalIds.length).reverse().slice(0, 24);
  const pair = pairOf(person, index);
  return { profileId: person.id, preferredLocale: person.locale, lockedEntries: [], currentEntries: [], recentFeedback: [],
    provisional: index.patterns.some(row => row.saves.length < 3),
    signals: index.patterns.map((row, g) => ({ id: `G${g + 1}`, statement: row.statement, status: row.saves.length >= 3 ? 'active' as const : 'emerging' as const, confidence: row.saves.length >= 3 ? 70 : 40,
      evidenceCount: row.saves.length, lastEvidenceAt: new Date(Math.max(...row.saves.map(ref => at(ref).getTime()))), inspirationIds: row.saves })),
    saves,
    ...(pair ? { collision: { saves: pair.ids.map(id => ({ id, material: renderSaveMaterial(materialOf(person.saves[Number(id.slice(1)) - 1]!, id), COLLISION_SAVE_CHARS) })), signalIds: pair.signals,
      hint: index.patterns[Number(pair.signals[0]!.slice(1)) - 1]!.statement, alreadySaid: [] } } : {}) };
}
export const chunk = <T>(rows: readonly T[], size: number): T[][] => Array.from({ length: Math.ceil(rows.length / size) }, (_, n) => rows.slice(n * size, n * size + size));

if (args[0] === 'write') {
  const set = args[1]!, version = flag('version') ?? 'today', round = flag('round') ?? '1', index = readAnswer<Record<string, Index>>(`0-index-${set}.json`);
  for (const [n, people] of chunk(peopleOf(set), Number(flag('per') ?? 2)).entries()) {
    const systems = new Map<string, string>(), blocks: string[] = [];
    const kinds = flag('only')?.split(',');
    const ask = (key: string, instruction: string, request: Request) => {
      if (kinds && !kinds.includes(key.split('/')[1]!)) return;
      systems.set(instruction, systemOf(request));
      const fields = JSON.stringify(request.generationConfig?.responseSchema);
      /* The second draft differs from the first by one paragraph: say only that. */
      const first = key.replace('/lead2', '/lead1'), look = (text: string) => text.split('\n\n').find(part => part.startsWith('For this draft'));
      if (first !== key && look(userOf(request))) {
        blocks.push(`===== REQUEST ${key}\nExactly the request ${first} again (same instruction, material and reply shape), answered separately, with its paragraph that starts "For this draft" replaced by:\n${look(userOf(request))}\n===== END ${key}`);
        return;
      }
      blocks.push(`===== REQUEST ${key}\nInstruction to follow: ${instruction}\nReply shape (JSON schema): ${fields}\n----- material\n${userOf(request)}\n===== END ${key}`);
    };
    for (const person of people) {
      const own = index[person.id]!, base = synthesisInput(person, own), last = person.saves.length - 1;
      ask(`${person.id}/lead1`, 'READING', buildTopOfMindSynthesisRequest({ ...base, angle: 'cross_context' }));
      ask(`${person.id}/lead2`, 'READING', buildTopOfMindSynthesisRequest({ ...base, angle: 'tension' }));
      /* The newest ten, as the product reads them. The development rounds gave the first four and judged against all, which made every guess look stale. */
      const early = person.saves.map((save, k) => ({ id: refOf(k), text: 'text' in save ? save.text ?? '' : '', prompt: null, material: renderSaveMaterial(materialOf(save, refOf(k)), 500) })).reverse().slice(0, 10);
      ask(`${person.id}/hunch`, 'HUNCH', buildHunchRequest({ preferredLocale: person.locale, saves: early, declined: [] }));
      const pair = pairOf(person, own);
      const openingFile = flag('opening');
      if (pair && openingFile) {
        /* The chat's first words are another branch's request; its instruction is read from a file. */
        const numbered = pair.ids.map((id, k) => `<<<save ${k + 1}>>>\n${JSON.stringify({ text: saveSourceTexts(materialOf(person.saves[Number(id.slice(1)) - 1]!, id)).join('\n').slice(0, 1200) })}\n<<<end save ${k + 1}>>>`);
        ask(`${person.id}/opener`, 'OPENING', { systemInstruction: { parts: [{ text: readFileSync(resolve(openingFile), 'utf8') }] }, contents: [{ role: 'user', parts: [{ text: [`Preferred locale: ${person.locale}`,
          `<<<the opening line they have just read>>>\n{{the body of the first entry you wrote for ${person.id}/lead1}}\n<<<end the opening line they have just read>>>`, ...numbered].join('\n\n') }] }], generationConfig: { responseSchema: { type: 'OBJECT', required: ['job', 'line', 'more', 'details', 'asks'] } } } as never);
      } else if (pair) ask(`${person.id}/opener`, 'OPENER', buildConversationOpenerRequest({ preferredLocale: person.locale, subject: { kind: 'top_of_mind_entry', text: `{{the body of the first entry you wrote for ${person.id}/lead1}}` },
        saves: pair.ids.map(id => ({ text: saveSourceTexts(materialOf(person.saves[Number(id.slice(1)) - 1]!, id)).join('\n').slice(0, 1200) })) }));
      const recent = person.saves.slice(Math.max(0, last - 8), last).map((save, k) => ({ id: refOf(Math.max(0, last - 8) + k), savedOn: save.at.slice(0, 10), excerpt: saveWords(save).slice(0, 200) })).reverse();
      ask(`${person.id}/reaction`, 'REACTION', buildSaveReactionRequest({ preferredLocale: person.locale, save: { savedOn: person.saves[last]!.at.slice(0, 10), material: renderSaveMaterial(materialOf(person.saves[last]!, refOf(last)), 2400) },
        recent, earlierCount: last } as never));
      if (args.includes('--tonight')) ask(`${person.id}/tonight`, 'TONIGHT', buildTonightLineRequest({ preferredLocale: person.locale, saves: person.saves.slice(-3).map((save, k) => ({ id: refOf(person.saves.length - 3 + k), material: renderSaveMaterial(materialOf(save, refOf(person.saves.length - 3 + k)), 600), talk: null })).reverse() }));
    }
    const out = resolve(ANSWERS, `${round}-write-${set}-${version}-${n + 1}.json`);
    packet(`${round}-write-${set}-${version}-${n + 1}.md`, `You are standing in for a language model. Below are instructions, then requests. Answer each request on its own, following only the instruction it names and the material inside it, exactly as if that were all you had been sent. Never carry anything from one request to another, except where a request says {{...}}. Follow the instruction as written, even where you would have written it differently. Do not explain. Do not mention this frame.

Write ONLY one JSON object to ${out}: each key is a request key (for example "${people[0]!.id}/lead1"), each value is that request's full JSON reply in its reply shape.

` + [...systems].map(([key, text]) => `########## INSTRUCTION ${key}\n${text}\n########## END INSTRUCTION ${key}`).join('\n\n') + '\n\n' + blocks.join('\n\n'));
  }
}

// ---------------------------------------------------------------------------
// arms: candidate instructions, one instruction to a packet, everyone in the set
// ---------------------------------------------------------------------------

if (args[0] === 'arms') {
  const set = args[1]!, round = flag('round')!, only = flag('only')?.split(',');
  const arms = JSON.parse(readFileSync(resolve(DIR, 'arms', flag('file') ?? 'arms.json'), 'utf8')) as Record<string, { instruction: string; shape: string }>;
  for (const [name, arm] of Object.entries(arms)) {
    if (only && !only.includes(name)) continue;
    const out = resolve(ANSWERS, `${round}-arm-${set}-${name}.json`);
    packet(`${round}-arm-${set}-${name}.md`, `You are standing in for a language model. Below is one instruction, then ${peopleOf(set).length} people. Answer for each person on their own, following only the instruction, as if that person were all you had been sent. Follow the instruction as written. Do not explain and do not mention this frame.

Write ONLY one JSON object to ${out}: each key is a person id, each value is ${arm.shape}. "saves" are the refs the line rests on.

########## INSTRUCTION
${arm.instruction}
########## END INSTRUCTION

` + peopleOf(set).map(person => `# person ${person.id}\nWrite in ${person.locale === 'ko-KR' ? 'Korean' : 'English'}.\n\n${savesBlock(person, 400)}`).join('\n\n\n'));
  }
}

// ---------------------------------------------------------------------------
// round two: a file of instructions against many small cases at once.
//   cases/<name>.json is [{ key, person, type, material, before? }]
// ---------------------------------------------------------------------------

export interface Case { key: string; person: string; type: string; material: string; before?: string }
/** The person's last save and the one two before it, each with only what came before, as the product reads them. */
export function reactionCases(set: string): Case[] {
  return peopleOf(set).flatMap(person => [...new Set([person.saves.length - 1, person.saves.length - (person.saves.length > 3 ? 3 : 2)])].filter(at => at >= 1).map(at => ({
    key: `${person.id}/r${at + 1}`, person: person.id, type: 'reaction', material: [`Write in ${person.locale === 'ko-KR' ? 'Korean' : 'English'}.`,
      `The save they just made:\n${renderSaveMaterial(materialOf(person.saves[at]!, refOf(at)), 2400)}`,
      'Their saves before it, newest first:', ...person.saves.slice(Math.max(0, at - 8), at).map((save, k) => `[${refOf(Math.max(0, at - 8) + k)}] ${saveWords(save).slice(0, 200)}`).reverse()].join('\n\n') })));
}
/** The product's own reaction request, whole, for each of those saves. */
if (args[0] === 'react') {
  const set = args[1]!, round = flag('round')!, out = resolve(ANSWERS, `${round}-react-${set}.json`), rows = reactionCases(set).filter(row => !(flag('without') ?? '').split(',').includes(row.person)).map(row => {
    const person = peopleOf(set).find(one => one.id === row.person)!, at = Number(row.key.split('/r')[1]) - 1;
    return { key: row.key, request: buildSaveReactionRequest({ preferredLocale: person.locale, save: { savedOn: person.saves[at]!.at.slice(0, 10), material: renderSaveMaterial(materialOf(person.saves[at]!, refOf(at)), 2400) },
      recent: person.saves.slice(Math.max(0, at - 8), at).map((save, k) => ({ id: refOf(Math.max(0, at - 8) + k), savedOn: save.at.slice(0, 10), excerpt: saveWords(save).slice(0, 200) })).reverse(), earlierCount: at } as never) };
  });
  packet(`${round}-react-${set}.md`, `You are standing in for a language model. Below is one instruction, then ${rows.length} requests. Answer each on its own, following only the instruction, as if that request were all you had been sent. Follow it as written. Read no other file. Do not explain and do not mention this frame.

Write ONLY one JSON object to ${out}: each key is a request key, each value is that request's full JSON reply. Reply shape (JSON schema): ${JSON.stringify(rows[0]!.request.generationConfig?.responseSchema)}

########## INSTRUCTION
${systemOf(rows[0]!.request)}
########## END INSTRUCTION

` + rows.map(row => `===== REQUEST ${row.key}\n${userOf(row.request)}\n===== END ${row.key}`).join('\n\n'));
}
if (args[0] === 'cases') writeFileSync(resolve(DIR, 'cases', `reaction-${args[1]}.json`), JSON.stringify(reactionCases(args[1]!), null, 1));
if (args[0] === 'ask') {
  const round = flag('round')!, only = flag('only')?.split(','), cases = JSON.parse(readFileSync(resolve(DIR, 'cases', flag('cases')!), 'utf8')) as Case[];
  for (const [name, instruction] of Object.entries(JSON.parse(readFileSync(resolve(flag('file')!), 'utf8')) as Record<string, string>)) {
    if (only && !only.includes(name)) continue;
    packet(`${round}-${name}.md`, `You are standing in for a language model. Below is one instruction, then ${cases.length} requests. Answer each request on its own, following only the instruction, as if that request were all you had been sent. Follow the instruction as written. Read no other file. Do not explain and do not mention this frame.

Write ONLY one JSON object to ${resolve(ANSWERS, `${round}-${name}.json`)}: each key is a request key, each value is that request's reply.

########## INSTRUCTION
${instruction}
########## END INSTRUCTION

` + cases.map(row => `===== REQUEST ${row.key}\n${row.material}\n===== END ${row.key}`).join('\n\n'));
  }
}

// ---------------------------------------------------------------------------
// judge: written lines, shuffled and unlabelled, beside the person's saves
// ---------------------------------------------------------------------------

export interface Item { id: string; person: string; type: string; source: string; line: string;
  /** The save a reaction was said right after: saves after it did not exist yet, so a judge must be told. */
  after?: string }
const hash = (text: string) => [...text].reduce((sum, char) => (Math.imul(sum, 31) + char.codePointAt(0)!) >>> 0, 7);

/** Every line written in a round, from today's request replies or from an arm's. */
export function itemsOf(set: string, round: string): Item[] {
  const items: Item[] = [];
  const add = (person: string, type: string, source: string, line?: string | null) => { if (line?.trim()) items.push({ id: '', person, type, source, line: line.trim() }); };
  for (const version of (flag('versions') ?? 'today').split(',')) for (let n = 1; existsSync(resolve(ANSWERS, `${round}-write-${set}-${version}-${n}.json`)); n += 1) {
    const replies = readAnswer<Record<string, any>>(`${round}-write-${set}-${version}-${n}.json`);
    for (const [key, reply] of Object.entries(replies)) {
      const [person, type] = key.split('/') as [string, string];
      if (type.startsWith('lead')) { add(person, 'home lead', version, reply.entries?.[0]?.body); if (type === 'lead1') add(person, 'other entry', version, reply.entries?.[1]?.body); }
      else add(person, type, version, reply.hunch ?? reply.question ?? (reply.more ? `${reply.line} ${reply.more}` : reply.line));
    }
  }
  const beside = flag('beside');
  if (beside) for (let n = 1; existsSync(resolve(ANSWERS, `${beside}-write-${set}-today-${n}.json`)); n += 1)
    for (const [key, reply] of Object.entries(readAnswer<Record<string, any>>(`${beside}-write-${set}-today-${n}.json`))) if (key.includes('/lead')) add(key.split('/')[0]!, 'home lead', 'today', reply.entries?.[0]?.body);
  const arms = flag('arms')?.split(',') ?? [];
  for (const arm of arms) for (const [person, reply] of Object.entries(readAnswer<Record<string, any>>(`${round}-arm-${set}-${arm}.json`))) {
    if (typeof reply.line === 'string') add(person, flag('type') ?? 'home lead', arm, reply.line);
    for (const [type, line] of Object.entries((reply.lines ?? {}) as Record<string, string | null>)) add(person, type, arm, line);
  }
  return numbered(set, items);
}
const numbered = (set: string, items: Item[]): Item[] => {
  items.sort((a, b) => peopleOf(set).findIndex(row => row.id === a.person) - peopleOf(set).findIndex(row => row.id === b.person) || hash(a.line) - hash(b.line));
  items.forEach((item, n) => { item.id = `L${n + 1}`; });
  return items;
};

if (args[0] === 'judge') {
  const set = args[1]!, name = flag('name') ?? flag('round')!, items = flag('items') ? numbered(set, JSON.parse(readFileSync(resolve(flag('items')!), 'utf8')) as Item[]) : itemsOf(set, flag('round')!), size = Number(flag('people') ?? 3);
  writeFileSync(resolve(DIR, `${name}-items-${set}.json`), JSON.stringify(items, null, 1));
  for (const [n, people] of chunk(peopleOf(set).filter(person => items.some(item => item.person === person.id)), size).entries()) for (const judge of ['a', 'b']) {
    const out = resolve(ANSWERS, `${name}-judge-${set}-${n + 1}${judge}.json`);
    const own = items.filter(item => people.some(person => person.id === item.person));
    packet(`${name}-judge-${set}-${n + 1}${judge}.md`, `An app reads what a person saved and says one line to them, on their home screen or as they open a chat. You judge such lines. Be strict and literal; most lines are not good. There is no expected share of passes. Judge every line on its own, as this person reading it once on a phone. Do not reward cleverness, accuracy or warmth by themselves.

For each line, in this order:

next: the exact words this person would now say to themselves, starting with "So I should ask", "So maybe" or "So I will". Write what THIS line causes, not what a coach could make of the saves. If all it gets is "true", "huh", "nice" or "so what?", write "none".
kind: "question", "thought", "act" or "none".
move: true only if next is not none AND belongs to this line, so that it would be a wrong answer for a line about somebody else, or for any line at all. Two lines here may make the same point about one person; that is no fault in either.
new: true if it says something no single save already says. False for one save said again or two saves laid side by side.
matters: true if it touches a choice, a belief, a relationship or a direction. False if it notices a surface feature: the language, format, length, date, time or number of saves, or a shared word.
true: true if every fact in it is in the saves and it reads them fairly. False for an invented fact, feeling or motive, or a contradiction the saves do not hold.
theirs: true if it would be wrong under every other person in this file. Put in fits the ids of any it would fit.
clear: true if a first-year university student gets it in one reading, in about two or three short lines on a phone. False if a clause has to be untangled or an abstract phrase does the work.
offered: true if it is something noticed and offered. False for a verdict on who they are, a diagnosis, a therapist's voice, praise or an instruction. A bold idea plainly offered as the speaker's own is still offered.
stance: true if it puts a thought or a position on the table that this person could agree with, argue with or run with in one reply. False if it only observes, however truly, or only asks.
bigger: true only if the line points at something larger that THIS person's own saves already point at (a thing they want to build, become, change or be for someone). False if it stays with an errand, or if the larger thing is the line's own invention. Many good lines are false here.
why: at most 15 words, the deciding reason.

Read no other file. Write ONLY one JSON object to ${out}: {"L1":{"next":"...","kind":"...","move":true,"new":true,"matters":true,"true":true,"theirs":true,"fits":[],"clear":true,"offered":true,"stance":true,"bigger":false,"why":"..."}, ...} with every line id below exactly once.

` + people.map(person => `# person ${person.id}\n\n## saves\n\n${savesBlock(person, 1200)}\n\n## lines\n\n${(judge === 'a' ? own : [...own].reverse()).filter(item => item.person === person.id).map(item => `${item.id}${item.after ? ` (said on screen right after they saved ${item.after}; saves after ${item.after} did not exist yet)` : ''}: ${item.line}`).join('\n')}`).join('\n\n\n'));
  }
}

// ---------------------------------------------------------------------------
// score
// ---------------------------------------------------------------------------

const GATES = ['move', 'new', 'matters', 'true', 'theirs', 'clear', 'offered'] as const;
type Verdict = Record<(typeof GATES)[number], boolean> & { stance?: boolean; bigger?: boolean; next: string; kind: string; why: string };
const passed = (row: Verdict) => GATES.every(gate => row[gate] === true);

if (args[0] === 'score') {
  const set = args[1]!, name = flag('name') ?? flag('round')!, items = JSON.parse(readFileSync(resolve(DIR, `${name}-items-${set}.json`), 'utf8')) as Item[];
  const read = (judge: string) => { const all: Record<string, Verdict> = {}; for (let n = 1; existsSync(resolve(ANSWERS, `${name}-judge-${set}-${n}${judge}.json`)); n += 1) Object.assign(all, readAnswer(`${name}-judge-${set}-${n}${judge}.json`)); return all; };
  const a = read('a'), b = read('b'), groups = new Map<string, Item[]>();
  const missing = items.filter(item => !a[item.id] || !b[item.id]);
  if (missing.length) console.log('UNJUDGED', missing.map(item => item.id).join(' '));
  for (const item of items) { const key = `${item.type} | ${item.source}`; groups.set(key, [...(groups.get(key) ?? []), item]); }
  const share = (n: number, of: number) => `${n}/${of} (${Math.round(100 * n / Math.max(1, of))}%)`;
  for (const [key, all] of [...groups].sort()) {
    const rows = all.filter(item => a[item.id] && b[item.id]);
    const both = rows.filter(item => passed(a[item.id]!) && passed(b[item.id]!)).length, one = rows.filter(item => passed(a[item.id]!) !== passed(b[item.id]!)).length;
    const stance = rows.some(item => a[item.id]!.stance !== undefined) ? `, with stance ${share(rows.filter(item => [a, b].every(judge => passed(judge[item.id]!) && judge[item.id]!.stance)).length, rows.length)}` : '';
    const bigger = rows.some(item => a[item.id]!.bigger !== undefined) ? `, points at something bigger ${share(rows.filter(item => a[item.id]!.bigger && b[item.id]!.bigger).length, rows.length)}` : '';
    const fails = GATES.map(gate => `${gate} ${rows.filter(item => !a[item.id]![gate] || !b[item.id]![gate]).length}`).join(', ');
    const kinds = ['question', 'thought', 'act', 'none'].map(kind => `${kind} ${rows.flatMap(item => [a[item.id]!, b[item.id]!]).filter(row => row.kind === kind).length}`).join(', ');
    console.log(`${key.padEnd(26)} both pass ${share(both, rows.length)}${stance}${bigger}, one judge only ${one} | failed by either: ${fails} | moves: ${kinds}`);
  }
  const rows = items.filter(item => a[item.id] && b[item.id]), same = rows.filter(item => passed(a[item.id]!) === passed(b[item.id]!)).length / rows.length;
  const pa = rows.filter(item => passed(a[item.id]!)).length / rows.length, pb = rows.filter(item => passed(b[item.id]!)).length / rows.length, chance = pa * pb + (1 - pa) * (1 - pb);
  console.log(`agreement ${Math.round(same * 100)}% of ${rows.length} lines, kappa ${((same - chance) / (1 - chance)).toFixed(2)}; judge a passes ${Math.round(pa * 100)}%, judge b ${Math.round(pb * 100)}%`);
  if (args.includes('--lines')) for (const item of rows) console.log(`\n${item.id} ${item.person} [${item.type} | ${item.source}] ${passed(a[item.id]!) ? 'P' : 'f'}${passed(b[item.id]!) ? 'P' : 'f'}\n  ${item.line}\n  a: ${a[item.id]!.next} (${a[item.id]!.why})\n  b: ${b[item.id]!.next} (${b[item.id]!.why})`);
}

// ---------------------------------------------------------------------------
// scorer: does the product's own candidate judge tell the good lines from the
// bad ones? The lines of an earlier judged round, through its real instruction.
// ---------------------------------------------------------------------------

if (args[0] === 'scorer') {
  const { TOP_OF_MIND_JUDGE_SYSTEM_INSTRUCTION } = await import('../../packages/api/src/queue/gemini.js');
  const set = args[1]!, name = flag('name')!, given = flag('items');
  if (given) writeFileSync(resolve(DIR, `${name}-items-${set}.json`), JSON.stringify(numbered(set, JSON.parse(readFileSync(resolve(given), 'utf8')) as Item[]), null, 1));
  const items = JSON.parse(readFileSync(resolve(DIR, `${name}-items-${set}.json`), 'utf8')) as Item[];
  const out = resolve(ANSWERS, `${name}-scorer-${set}.json`);
  packet(`${name}-scorer-${set}.md`, `You are standing in for a language model. Follow the instruction for every candidate below, as if each person's candidates were all you had been sent. Read no other file. Write ONLY one JSON object to ${out}: {"L1":{"heard":"...","next":1,"stance":1,"new":1,"matters":1,"evidenced":1,"clear":1,"readsOnce":true,"inventsFacts":false,"reasons":["..."]}, ...} with every candidate id exactly once.

########## INSTRUCTION
${TOP_OF_MIND_JUDGE_SYSTEM_INSTRUCTION}
########## END INSTRUCTION

` + peopleOf(set).filter(person => items.some(item => item.person === person.id)).map(person => `# person ${person.id}\n\n## saves\n\n${savesBlock(person, 400)}\n\n## candidates\n\n${items.filter(item => item.person === person.id).map(item => `${item.id}${item.after ? ` (said on screen right after they saved ${item.after}; saves after ${item.after} did not exist yet)` : ''}: ${item.line}`).join('\n')}`).join('\n\n\n'));
}
