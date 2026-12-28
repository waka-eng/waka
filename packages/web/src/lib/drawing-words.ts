/**
 * THE SAME DRAWING, SAID (founder, 2026-12-28; accessibility). A drawing is
 * only for eyes until its relations are words, so one sentence or two say
 * what it shows, from the spec alone: no model writes it, so it can never say
 * more than the drawing does. Pure.
 */
import type { DrawingLink, DrawingSpec, DrawingThing } from './drawing-spec';

/** 이/가, 은/는 and the rest, by whether the word before ends closed. */
export function withParticle(word: string, closed: string, open: string): string {
  const last = [...word.replace(/[^\p{L}\p{N}]+$/u, '')].at(-1) ?? '', code = last.charCodeAt(0) - 0xac00;
  const isClosed = code >= 0 && code < 11172 ? code % 28 > 0 : /[lmnrLMNR]/u.test(last);
  return `‘${word}’${isClosed && !(closed === '으로' && code % 28 === 8) ? closed : open}`;
}
const KO: Record<DrawingLink['how'], (a: string, b: string) => string> = {
  leads: (a, b) => `${withParticle(a, '은', '는')} ${withParticle(b, '으로', '로')} 이어져요`,
  holds_up: (a, b) => `${withParticle(a, '이', '가')} ${withParticle(b, '을', '를')} 받쳐 줘요`,
  pulls: (a, b) => `${withParticle(a, '과', '와')} ${withParticle(b, '은', '는')} 서로 반대쪽에 있어요`,
  contains: (a, b) => `${withParticle(a, '이', '가')} ${withParticle(b, '을', '를')} 품고 있어요`,
  shares: (a, b) => `${withParticle(a, '에는', '에는')} ${withParticle(b, '이', '가')} 있어요`,
  feeds: (a, b) => `${withParticle(a, '이', '가')} 다시 ${withParticle(b, '을', '를')} 키워요`,
};
const EN: Record<DrawingLink['how'], (a: string, b: string) => string> = {
  leads: (a, b) => `“${a}” leads to “${b}”`, holds_up: (a, b) => `“${a}” holds up “${b}”`, pulls: (a, b) => `“${a}” pulls against “${b}”`,
  contains: (a, b) => `“${a}” holds “${b}” inside it`, shares: (a, b) => `“${a}” has “${b}” in it`, feeds: (a, b) => `“${a}” keeps feeding “${b}”`,
};
export function drawingInWords(spec: DrawingSpec, korean: boolean): string {
  const by = new Map(spec.things.map(thing => [thing.id, thing])), word = (thing: DrawingThing) => thing.words, parts: string[] = [];
  const quote = (text: string) => korean ? `‘${text}’` : `“${text}”`, list = (things: DrawingThing[]) => things.map(thing => quote(word(thing))).join(', ');
  for (const link of spec.links) parts.push((korean ? KO : EN)[link.how](by.get(link.from)!.words, by.get(link.to)!.words));
  if (spec.arrange === 'inside' && !spec.links.length) parts.push(korean ? `겉에서 안쪽으로 ${list(spec.things)}` : `From the outside in: ${list(spec.things)}`);
  if (spec.arrange === 'time' && !spec.things.some(thing => thing.way)) for (const [slot, ko, en] of [['before', '전에는', 'Before'], ['now', '지금은', 'Now'], ['after', '다음에는', 'After']] as const) { const here = spec.things.filter(thing => thing.at === slot); if (here.length) parts.push(korean ? `${ko} ${list(here)}` : `${en}: ${list(here)}`); }
  for (const thing of spec.things.filter(each => each.way)) parts.push(korean ? `${withParticle(thing.words, '은', '는')} 갈수록 ${thing.way === 'rises' ? '커져요' : '옅어져요'}` : `“${thing.words}” ${thing.way === 'rises' ? 'grows' : 'fades'} over time`);
  if (spec.ends && spec.sides) for (const thing of spec.things) { const [side, height] = (thing.at ?? '').split('_'), a = spec.ends[side === 'right' ? 1 : 0], b = spec.sides[height === 'top' ? 1 : 0]; parts.push(korean ? `${withParticle(thing.words, '은', '는')} ${a}, ${b} 쪽` : `“${thing.words}” is ${a}, ${b}`); }
  for (const thing of spec.things) if (thing.state) parts.push(korean ? `${withParticle(thing.words, '은', '는')} ${thing.state === 'not_yet' ? '이 가운데 아직 없어요' : '고르지 않은 쪽이에요'}` : `“${thing.words}” is ${thing.state === 'not_yet' ? 'not there yet among these' : 'the one not taken'}`);
  const lit = by.get(spec.lit);
  return `${parts.join('. ')}.${lit ? korean ? ` 가운데 빛나는 건 ${withParticle(lit.words, '이에요', '예요')}.` : ` The lit part is “${lit.words}”.` : ''}`;
}
