/** RIGHT AFTER A SAVE: THE EARLIER SAVE ITSELF, OR NOTHING (founder,
 * 2026-12-26). Whether there is a link is decided in code: the line holds a
 * detail that is really in each save, claims no time and no cause, is short,
 * and an old or distant save is chosen before a same-day near-repeat; a save
 * from the same sitting is never linked.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The gate and the choice are
 * pure; the offered links are written here as a model might write them, in
 * English and Korean. No live model wrote any of them. */
import { describe, expect, it } from 'vitest';

import { buildSaveReactionRequest, parseSaveReaction } from '../queue/gemini.js';
import { ECHO_MIN_AGE_DAYS } from './save-echoes.js';
import { chooseSaveLink, judgeSaveLink, linkTier, SAME_SITTING_MINUTES, SAVE_LINK_MAX_KO, SAVE_LINK_MAX_WORDS_EN, SAVE_LINKS_OFFERED, type SaveLinkCandidate, type SaveLinkContext } from './save-link.js';

const NOW = new Date('2026-12-26T12:00:00Z');
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);
const daysAgo = (days: number) => minutesAgo(days * 24 * 60);
const earlier = (id: string, ground: string, savedAt: Date, more: Partial<SaveLinkCandidate> = {}): SaveLinkCandidate => ({ id, ground, savedAt, near: true, sharesSignal: null, ...more });

const potter = 'A potter in Icheon who fires her kiln only at night, alone.';
const baker = earlier('baker', 'The baker on our street starts the ovens before anyone is awake.', daysAgo(40));
const context = (candidates: SaveLinkCandidate[], ground = potter): SaveLinkContext => ({ ground, savedAt: NOW, preferredLocale: 'en-US', candidates });
const refusal = (line: string, candidates = [baker], ground = potter, to = candidates[0]!.id) => {
  const judged = judgeSaveLink({ to, line }, context(candidates, ground));
  return 'refused' in judged ? judged.refused : null;
};

describe('a link stands only when the line is held to both saves', () => {
  it('passes a line that copies a detail from each save', () => {
    const judged = judgeSaveLink({ to: 'baker', line: 'The potter at her kiln and the baker at the ovens both work while others sleep.' }, context([baker]));
    expect(judged).toEqual({ to: 'baker', line: 'The potter at her kiln and the baker at the ovens both work while others sleep.', tier: 0, near: true });
  });

  it('refuses a line grounded on one side only', () => {
    expect(refusal('The potter and her kiln stand alone in the dark.')).toBe('ungrounded_earlier');
    expect(refusal('The baker and the ovens wait for the street.')).toBe('ungrounded_new');
    expect(refusal('Both of these share the same quiet devotion.')).toBe('ungrounded_new');
  });

  it('for a pair not near by meaning, a word the two happen to share is not a citation', () => {
    const far = earlier('far', 'A kiln diagram from a ceramics textbook.', daysAgo(3), { near: false });
    expect(refusal('The potter and her kiln.', [far])).toBe('ungrounded_earlier');
    expect(refusal('The potter beside the kiln diagram from a textbook.', [far])).toBeNull();
    expect(refusal('The potter and her kiln.', [{ ...far, near: true }])).toBeNull();
  });

  /* Found on a first day, 2026-12-29: "국 간을 볼 때도 ..." named the first inspiration
     by its soup and its eyes, and the two could not be opened together. */
  it('a word of one syllable is a word of the save, when only that save says it', () => {
    const guitar = '기타는 불을 끄고 조율하면 더 잘 들린다';
    const soup = earlier('soup', '국은 눈을 감고 간을 봐야 맛을 안다', minutesAgo(1));
    const says = (line: string, candidate = soup, ground = guitar) => { const judged = judgeSaveLink({ to: candidate.id, line }, { ...context([candidate], ground), preferredLocale: 'ko-KR', amongFirst: true }); return 'refused' in judged ? judged.refused : null; };
    expect(says('국도 기타도, 눈을 쉬게 하면 더 잘 느껴져요.')).toBeNull();
    expect(says('기타는 불을 끄면 더 잘 들려요.'), 'of the new one alone').toBe('ungrounded_earlier');
    expect(says('기타 소리를 이번에 할 수 있으면 좋겠어요.'), 'words that fit anything').toBe('ungrounded_earlier');
    const snow = earlier('snow', '첫 눈 오는 날에는 일찍 나간다', minutesAgo(1));
    expect(says('눈을 감으면 기타 소리가 잘 들려요.', snow, '기타는 눈 감고 조율하면 잘 들린다'), 'the same syllable in both may be two words').toBe('ungrounded_earlier');
    const autumn = earlier('autumn', '가을 바다는 비어 있어서 좋다', minutesAgo(1));
    expect(says('기타 소리가 멀리 가는 것 같아요.', autumn), 'a verb is not the start of a noun').toBe('ungrounded_earlier');
  });

  /* Notes carried over from another app come in one minute and were written over years. */
  it('two that were brought in are not one sitting; one of them and one written here still are', () => {
    const line = 'The potter at her kiln and the baker at the ovens both work while others sleep.';
    const near = (candidate: boolean, own: boolean) => {
      const judged = judgeSaveLink({ to: 'baker', line }, { ...context([{ ...baker, savedAt: minutesAgo(1), ...(candidate ? { broughtIn: true } : {}) }]), ...(own ? { broughtIn: true } : {}) });
      return 'refused' in judged ? judged.refused : judged.tier;
    };
    expect(near(true, true)).toBe(2);
    expect(near(true, false)).toBe('same_sitting');
    expect(near(false, true)).toBe('same_sitting');
    expect(near(false, false)).toBe('same_sitting');
  });

  it('refuses a claim about time or cause, unless a save itself says the word', () => {
    for (const line of [
      'The potter came a day after the baker and the ovens.',
      'The potter, since the baker and the ovens.',
      'The potter, because you liked the baker and the ovens.',
      'The potter again, like the baker and the ovens.',
      'The potter sits near the baker and the ovens from months ago.',
      'The baker and the ovens led you to the potter.',
    ]) expect(refusal(line), line).toBe('time_or_cause');
    const afterHours = earlier('bar', 'After Hours, a bar that opens when the kitchens close.', daysAgo(30));
    expect(refusal('The potter at night and the bar called After Hours.', [afterHours])).toBeNull();
  });

  it('refuses a question, a numeral, a dash, a horoscope and a banned word', () => {
    expect(refusal('Is the potter like the baker at the ovens?')).toBe('question');
    expect(refusal('The potter and the baker, 2 of a kind at the ovens.')).toBe('not_plain');
    expect(refusal('The potter — the baker at the ovens.')).toBe('not_plain');
    expect(refusal('You are someone who loves the potter and the baker.')).toBe('not_plain');
    expect(refusal('A note on the potter and the baker at the ovens.')).toBe('not_plain');
  });

  it(`holds an English line to ${SAVE_LINK_MAX_WORDS_EN} words and a Korean line to ${SAVE_LINK_MAX_KO} characters`, () => {
    const long = `The potter at her kiln and the baker at the ovens ${'and so on '.repeat(5)}both work while others sleep.`;
    expect(long.split(' ').length).toBeGreaterThan(SAVE_LINK_MAX_WORDS_EN);
    expect(refusal(long)).toBe('too_long');
    const 도예가 = '이천의 도예가는 밤에만 가마에 불을 지펴요.';
    const 빵집 = earlier('bread', '우리 골목 빵집은 새벽 세 시에 오븐을 켜요.', daysAgo(40));
    const ko = (line: string) => { const judged = judgeSaveLink({ to: 'bread', line }, { ...context([빵집], 도예가), preferredLocale: 'ko-KR' }); return 'refused' in judged ? judged.refused : null; };
    expect(ko('도예가의 가마도 빵집 오븐도 모두 잠든 시간에 켜져요.')).toBeNull();
    expect(ko('도예가의 가마도 빵집 오븐도 모두가 깊이 잠들어 있는 아주 조용한 시간에 혼자서 켜져요.')).toBe('too_long');
    expect(ko('도예가의 가마도 빵집 오븐도 잠든 시간에 켜집니다.')).toBe('not_plain');
    expect(ko('The potter at the 가마 and the 빵집 with its 오븐.')).toBe('wrong_language');
    expect(ko('도예가의 가마는 빵집 오븐 다음 날 켜져요.')).toBe('time_or_cause');
  });

  it('refuses a save that was never offered', () => {
    expect(refusal('The potter and the baker at the ovens.', [baker], potter, 'someone-else')).toBe('unknown_save');
  });
});

describe('which earlier save is linked', () => {
  const line = 'The potter at her kiln and the baker at the ovens.';
  const at = (id: string, savedAt: Date, more: Partial<SaveLinkCandidate> = {}) => earlier(id, baker.ground, savedAt, more);

  it('never links a save from the same sitting, and then says nothing', () => {
    const sitting = at('sitting', minutesAgo(SAME_SITTING_MINUTES - 1));
    expect(linkTier(sitting, NOW)).toBeNull();
    expect(refusal(line, [sitting])).toBe('same_sitting');
    expect(chooseSaveLink([{ to: 'sitting', line }], context([sitting]))).toBeNull();
    expect(linkTier(at('just-out', minutesAgo(SAME_SITTING_MINUTES)), NOW)).toBe(2);
  });

  it('skips the same-sitting save for another that stands', () => {
    const sitting = at('sitting', minutesAgo(5)), week = at('week', daysAgo(4));
    expect(chooseSaveLink([{ to: 'sitting', line }, { to: 'week', line }], context([sitting, week]))?.to).toBe('week');
  });

  it('prefers an echo over yesterday and over a same-day near-repeat, whatever order the model gave', () => {
    const today = at('today', minutesAgo(90)), yesterday = at('yesterday', daysAgo(1.5)), echo = at('echo', daysAgo(ECHO_MIN_AGE_DAYS));
    expect([today, yesterday, echo].map(row => linkTier(row, NOW))).toEqual([2, 1, 0]);
    expect(chooseSaveLink([{ to: 'today', line }, { to: 'echo', line }], context([today, yesterday, echo]))?.to).toBe('echo');
    expect(chooseSaveLink([{ to: 'today', line }, { to: 'yesterday', line }], context([today, yesterday, echo]))?.to).toBe('yesterday');
    expect(chooseSaveLink([{ to: 'today', line }], context([today, yesterday, echo]))?.to).toBe('today');
  });

  it('places a save no signal holds together with this one beside an echo', () => {
    const same = at('same', daysAgo(2), { sharesSignal: true }), different = at('different', minutesAgo(120), { sharesSignal: false });
    expect(linkTier(different, NOW)).toBe(0);
    expect(chooseSaveLink([{ to: 'same', line }, { to: 'different', line }], context([same, different]))?.to).toBe('different');
  });

  it('between two in the same place, the older; a refused one never outranks a standing one', () => {
    const old = at('old', daysAgo(200)), older = at('older', daysAgo(400));
    expect(chooseSaveLink([{ to: 'old', line }, { to: 'older', line }], context([old, older]))?.to).toBe('older');
    expect(chooseSaveLink([{ to: 'older', line: 'Nothing of either here.' }, { to: 'old', line }], context([old, older]))?.to).toBe('old');
    expect(chooseSaveLink([], context([old]))).toBeNull();
    expect(chooseSaveLink(undefined, context([old]))).toBeNull();
  });

  it(`judges at most ${SAVE_LINKS_OFFERED} offered links`, () => {
    const old = at('old', daysAgo(200));
    const offered = [{ to: 'old', line: 'Nothing of either here.' }, { to: 'old', line: 'Still nothing of either.' }, { to: 'old', line }];
    expect(chooseSaveLink(offered, context([old]))).toBeNull();
  });
});

describe('the one reaction call carries the links', () => {
  const input = { preferredLocale: 'en-US' as const, save: { id: 's', savedOn: '2026-12-26', material: potter }, recent: [], earlierCount: 0 };

  it('asks for them in the same request, with no second call', () => {
    const request = buildSaveReactionRequest(input);
    const schema = request.generationConfig?.responseSchema as { required: string[]; properties: Record<string, { maxItems?: number }> };
    expect(schema.required).toContain('links');
    expect(schema.properties.links?.maxItems).toBe(SAVE_LINKS_OFFERED);
    expect(request.systemInstruction?.parts?.[0]?.text).toMatch(/copying one concrete detail from this save and one concrete detail from that save/);
    expect(request.systemInstruction?.parts?.[0]?.text).toMatch(new RegExp(`at most ${SAVE_LINK_MAX_WORDS_EN} words. Korean: at most ${SAVE_LINK_MAX_KO} characters`));
  });

  it('drops a malformed link alone, never the line', () => {
    const parsed = parseSaveReaction({ line: 'A potter at her kiln.', anchor: 'potter', connectsTo: [], links: [{ to: 'baker' }, { to: 'baker', line: 'The potter and the baker.' }, 'x'] });
    expect(parsed.line).toBe('A potter at her kiln.');
    expect(parsed.links).toEqual([{ to: 'baker', line: 'The potter and the baker.' }]);
    expect(parseSaveReaction({ line: 'A potter at her kiln.', anchor: 'potter', connectsTo: [], links: 'no' }).links).toEqual([]);
  });
});
