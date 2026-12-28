/**
 * ═══ A THOUGHT AS A DRAWING, IN WORDS ONLY (founder, 2026-12-28) ═══
 *
 * "we don't need to like predefine what the visuals look like. They can be
 * like generated upon demand ... I guess like some kind of pre-templates
 * would be great."
 *
 * What a model may say about a picture: a few THINGS in short words, how they
 * RELATE, and one hint of ARRANGEMENT. Never SVG, HTML, a colour, a size or a
 * coordinate: `drawing-layout.ts` decides every one of those, on the device,
 * for nothing. This file holds the grammar and its bounds and is read by both
 * sides: the API refuses a spec outside it, the web draws one inside it.
 * Pure: no DOM, no network, no imports.
 */
export const DRAWING_ARRANGEMENTS = ['meeting', 'branching', 'layered', 'inside', 'beside', 'weighing', 'circling', 'time', 'two_ways'] as const;
export type DrawingArrangement = (typeof DRAWING_ARRANGEMENTS)[number];
/** a leads to b; a holds up b; a pulls against b; a contains b; a shares b (b is what two of them hold); a keeps feeding b. */
export const DRAWING_RELATIONS = ['leads', 'holds_up', 'pulls', 'contains', 'shares', 'feeds'] as const;
export type DrawingRelation = (typeof DRAWING_RELATIONS)[number];
/** Left out: it is. `not_taken`: what was passed over. `not_yet`: not there among the things shown. */
export type DrawingState = 'not_taken' | 'not_yet';
/** On a time line: where. Along two directions: which corner. */
export const DRAWING_PLACES = ['before', 'now', 'after', 'left_top', 'right_top', 'left_bottom', 'right_bottom'] as const;
export type DrawingPlace = (typeof DRAWING_PLACES)[number];
export type DrawingWay = 'rises' | 'fades';

export interface DrawingThing {
  id: string; words: string;
  /** The number of the supplied inspiration, line or principle it is; 0 or absent: of this inspiration. */
  from?: number;
  state?: DrawingState; at?: DrawingPlace; way?: DrawingWay;
}
export interface DrawingLink { from: string; to: string; how: DrawingRelation }
export interface DrawingSpec {
  arrange: DrawingArrangement;
  things: DrawingThing[];
  links: DrawingLink[];
  /** The one thing that is the point. */
  lit: string;
  /** The two ends of the direction across (time, two directions). */
  ends?: [string, string];
  /** The two ends of the direction up: bottom, then top. */
  sides?: [string, string];
}
/** What a thing that is not of this inspiration is: decides its form alone. */
export type DrawingSource = 'inspiration' | 'line' | 'principle';

export const DRAWING_MAX_THINGS = 7;
export const DRAWING_MAX_LINKS = 8;
/** How many earlier inspirations, lines and principles one drawing may show. */
export const DRAWING_MAX_WOVEN = 3;
/** Longest words on one thing, in characters. A line or a principle is a sentence, so it gets more. */
export const DRAWING_WORDS = { ko: 16, en: 30, koSentence: 24, enSentence: 46, koEnd: 6, enEnd: 10 } as const;

export const isKoreanText = (text: string): boolean => /[가-힣]/u.test(text);
/** Whether the words fit the bound for what they are on. */
export function drawingWordsFit(words: string, sentence = false): boolean {
  const max = isKoreanText(words) ? (sentence ? DRAWING_WORDS.koSentence : DRAWING_WORDS.ko) : (sentence ? DRAWING_WORDS.enSentence : DRAWING_WORDS.en);
  const longest = Math.max(0, ...words.split(/\s+/u).map(word => [...word].length));
  return words.trim().length > 0 && [...words].length <= max && longest <= (isKoreanText(words) ? 8 : 14);
}

export type DrawingShapeIssue = 'too_many' | 'ids' | 'words' | 'links' | 'loose' | 'lit' | 'ends' | 'places';
/** What is wrong with a spec's shape, or null. Says nothing about its truth. */
export function drawingShapeIssue(spec: DrawingSpec, kinds: ReadonlyMap<number, DrawingSource> = new Map()): DrawingShapeIssue | null {
  const { things, links } = spec, ids = new Set(things.map(thing => thing.id));
  if (things.length < 2 || things.length > DRAWING_MAX_THINGS || links.length > DRAWING_MAX_LINKS) return 'too_many';
  if (ids.size !== things.length || things.some(thing => !thing.id)) return 'ids';
  if (things.some(thing => { const kind = thing.from ? kinds.get(thing.from) : undefined; return !drawingWordsFit(thing.words, kind === 'line' || kind === 'principle'); })) return 'words';
  if (new Set(things.map(thing => thing.words.replace(/\s+/gu, '').toLowerCase())).size !== things.length) return 'words';
  if (!ids.has(spec.lit)) return 'lit';
  const lit = things.find(thing => thing.id === spec.lit)!;
  if (lit.state === 'not_taken') return 'lit';
  const pairs = new Set(links.map(link => `${link.from}|${link.to}`));
  if (links.some(link => link.from === link.to || !ids.has(link.from) || !ids.has(link.to)) || pairs.size !== links.length) return 'links';
  for (const ends of [spec.ends, spec.sides]) if (ends && (ends.length !== 2 || ends.some(word => { const n = [...word].length; return n < 1 || n > (isKoreanText(word) ? DRAWING_WORDS.koEnd : DRAWING_WORDS.enEnd); }))) return 'ends';
  if (spec.arrange === 'two_ways') return !spec.ends || !spec.sides ? 'ends' : links.length || things.some(thing => !thing.at?.includes('_')) ? 'places' : null;
  if (spec.arrange === 'time' && things.some(thing => thing.way)) return things.length > 3 || things.some(thing => !thing.way && !thing.at) ? 'places' : null;
  /* Every other thing stands in the drawing for how it relates to the rest. */
  const placed = (thing: DrawingThing) => spec.arrange === 'time' && thing.at !== undefined;
  const reached = new Set([things.find(thing => !placed(thing))?.id ?? things[0]!.id]);
  for (const thing of things) if (placed(thing)) reached.add(thing.id);
  for (let grew = true; grew;) { grew = false; for (const link of links) if (reached.has(link.from) !== reached.has(link.to)) { reached.add(link.from); reached.add(link.to); grew = true; } }
  return spec.arrange !== 'inside' && reached.size !== things.length ? 'loose' : null;
}
