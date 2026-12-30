/** A FEELING IS GIVEN TO AN INSPIRATION ONLY IF IT SHOWS IT, AND A LINE OVER
 * TWO SAYS MORE THAN THAT THEY ARE ALIKE (2026-12-30, Law 12).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The checks are pure. The ten
 * pairs (`test/fixtures/says-more-pairs.ts`) and every line here are
 * invented. No live model wrote any of them, so nothing here shows what a
 * live writer does with its new instruction. */
import { describe, expect, it } from 'vitest';

import { FRESH_EN, FRESH_KO } from '../../test/fixtures/says-more-fresh.js';
import { HONEST_BAD, HONEST_GOOD } from '../../test/fixtures/says-more-honest.js';
import { SAYS_MORE_PAIRS } from '../../test/fixtures/says-more-pairs.js';
import { buildSaveReactionRequest, HUNCH_SYSTEM_INSTRUCTION, SAVE_REACTION_SYSTEM_INSTRUCTION } from '../queue/gemini.js';
import { borrowsFeeling, claimsFeeling, lendsFeeling, MAY_CLAIM_FEELING, onlyAlike, pointsAtText } from './borrowed-feeling.js';
import { lineBarFeedback, lineBarIssue, LINE_BAR_RULES } from './line-bar.js';
import { judgeSaveLink } from './save-link.js';
import type { SaveMaterial } from './save-material.js';
import { judgeSaveReaction } from './save-reaction-gates.js';
import { lineOverEarlier } from './save-thought.js';
import { usesDash } from './top-of-mind-quality.js';

const made = (id: string, text: string, picture: string | null, at: string): SaveMaterial => ({ id, createdAt: new Date(at), kind: null, text, prompt: null, reflections: [],
  attachments: picture ? [{ type: 'image', text: picture, title: null, hostname: null, name: null }] : [] });

describe.each(SAYS_MORE_PAIRS)('$name', ({ ko, picture, earlier, anchor, alike, link, good }) => {
  const own = made('new', '', picture, '2026-12-29'), old = made('old', earlier, null, '2026-11-01');
  const saves = [{ id: 'new', texts: [picture] }, { id: 'old', texts: [earlier] }], both = [picture, earlier];
  it('a line that only calls them alike is refused when it is written, and hidden later only when it is untrue', () => {
    for (const { line, is } of alike) {
      expect(borrowsFeeling(line, both), line).toBe(is === 'borrowed');
      expect(lineBarIssue(line, saves), line).toBe(is === 'borrowed' ? 'borrowed_feeling' : 'only_alike');
      expect(lineOverEarlier(own, old, line), line).toBe(is === 'borrowed' ? null : line);
    }
    const bare = alike.every(row => row.is === 'bare');
    expect(borrowsFeeling(link, both) || onlyAlike(link), link).toBe(true);
    const judged = judgeSaveLink({ to: 'old', line: link }, { ground: picture, voice: '', preferredLocale: ko ? 'ko-KR' : 'en-US', savedAt: own.createdAt, candidates: [{ id: 'old', savedAt: old.createdAt, ground: earlier, near: true, sharesSignal: null }] });
    expect('refused' in judged, link).toBe(!bare);
  });
  it('a line that leaves them something is written and shown', () => {
    for (const line of good) {
      expect(judgeSaveReaction({ line, anchor, connectsTo: ['old'] }, { ground: picture, voice: '', preferredLocale: ko ? 'ko-KR' : 'en-US', recent: [{ id: 'old', savedOn: '2026-11-01', excerpt: earlier }], earlierCount: 9 }), line).toMatchObject({ line });
      expect(lineBarIssue(line, saves), line).toBeNull();
      expect(lineOverEarlier(own, old, line), line).toBe(line);
    }
  });
});

const RUN = '달리기는 누구나 할 수 있다! 오늘 신발 끈부터 묶자. 걱정할 필요 없다.', AFTER = '졸업하고 뭐 하지, 아무것도 못 하면 어떡하지';
const RUN_EN = 'Anyone can run. Tie your shoes today and go. Do not worry about pace!', AFTER_EN = 'No idea what I do after graduation and it scares me';
describe('wordings nobody tuned it on first', () => {
  it.each([
    '달리기 이야기에도 졸업 뒤 걱정과 똑같은 불안이 있어요.', '신발 끈 묶기와 졸업 뒤의 막막함은 비슷한 마음에서 나왔어요.', '달리기도 졸업도 결국 같은 걱정을 하고 있네요.', '달리기를 권하는 말은 졸업 걱정과 결이 같아요.',
  ])('refuses %s', (line) => { expect(borrowsFeeling(line, [RUN, AFTER])).toBe(true); });
  it.each(['Tying your shoes comes from the same fear as graduation.', 'Running and graduation are two sides of one worry.'])('refuses %s', (line) => { expect(borrowsFeeling(line, [RUN_EN, AFTER_EN])).toBe(true); });
  it.each([
    '졸업 뒤 걱정을 한 번에 풀 순 없으니까, 이번 주엔 신발 끈 묶을 만큼 작은 일 하나면 될지도 몰라요.', '같은 길을 달리는 사람한테 졸업하고 뭐 했는지 물어보면 어때요?',
    '달리기 앞에서는 걱정이 없는데 졸업 앞에서만 생긴다면, 무서운 건 시작이 아니라 끝일지도 몰라요.', '달리기와 졸업은 같은 걱정이 아니라서, 달리기는 오늘 해도 될지도 몰라요.', '둘 다 첫 삼 분이 제일 어려워요.',
  ])('lets %s stand', (line) => { expect([borrowsFeeling(line, [RUN, AFTER]), onlyAlike(line), pointsAtText(line)]).toEqual([false, false, false]); });
  it.each([
    'Maybe the fear after graduation needs a first step as small as tying your shoes.', 'Running does not carry the worry graduation does, so maybe start with a run and decide after.',
    'You could share the hope in the run with someone who is also graduating.', 'Running is not the same worry as graduation, so maybe start there.', 'The potter at her kiln and the baker at the ovens both work while others sleep.',
  ])('lets %s stand', (line) => { expect([borrowsFeeling(line, [RUN_EN, AFTER_EN]), onlyAlike(line), pointsAtText(line)]).toEqual([false, false, false]); });
  it('the looser wordings, not caught before 2026-12-30', () => {
    expect(borrowsFeeling('졸업 뒤가 두려운 마음이 달리기 글에도 그대로 있어요.', [RUN, AFTER])).toBe(true);
    expect(borrowsFeeling('The run is scared of the same thing your graduation is.', [RUN_EN, AFTER_EN])).toBe(true);
  });
  it.each([FRESH_KO, FRESH_EN])('a set written before they were looked for: every untrue one is caught, no honest one is', ({ plain, felt, bad, good }) => {
    for (const line of bad) expect(borrowsFeeling(line, [plain, felt]), line).toBe(true);
    for (const line of good) expect([borrowsFeeling(line, [plain, felt]), onlyAlike(line), pointsAtText(line)], line).toEqual([false, false, false]);
    /* Both do feel it: nothing is given to either. */
    for (const line of bad) expect(borrowsFeeling(line, [felt, felt]), line).toBe(false);
  });
  it('a set written before the check was eased: a stored line that lends a feeling is taken back, an honest one never is', () => {
    for (const { line, of } of HONEST_BAD) expect([lendsFeeling(line, of), borrowsFeeling(line, of)], line).toEqual([true, true]);
    for (const { line, of } of HONEST_GOOD) expect(lendsFeeling(line, of), line).toBe(false);
  });
  it('where neither names the feeling a new line is asked for again and a stored one stays', () => {
    const line = '아버지 외투랑 빈 의자가 같은 슬픔을 말해요', of = ['아버지 외투가 아직 현관에 걸려 있다', '저녁마다 의자 하나가 비어 있다'];
    expect([borrowsFeeling(line, of), lendsFeeling(line, of)]).toEqual([true, false]);
    expect(lendsFeeling(line, [of[0]!, '아버지가 없어서 슬프다'])).toBe(true);
  });
  it.each(['같은 바람이 두 곳에서 불었네요.', '걱정이 닮은 게 아니라 준비하는 방식이 닮았어요.', 'Both hope for rain, and each fears the wind.', 'They mirror a feeling you wrote down in June.',
    '면접과 달리기는 불안이 같다고 말하기 어려워요.', 'Both keep time, and only one of them carries guilt.', 'The log could hold the worry for you: write the rent in it.'])('lets %s stand, new or stored', line => {
    for (const of of [[AFTER, RUN], [AFTER_EN, RUN_EN], ['', '']]) expect([borrowsFeeling(line, of), lendsFeeling(line, of)]).toEqual([false, false]);
  });
  it('asked as a guess it is still said: 같은 걱정이지 않을까요', () => { expect(borrowsFeeling('달리기도 졸업도 같은 걱정이지 않을까요?', [RUN, AFTER])).toBe(true); });
  it('the database asks for the words of every line that may need them', () => {
    const may = new RegExp(MAY_CLAIM_FEELING, 'iu');
    const lines = [...HONEST_BAD.map(row => row.line), ...HONEST_GOOD.map(row => row.line), ...FRESH_KO.bad, ...FRESH_EN.bad, ...SAYS_MORE_PAIRS.flatMap(pair => [...pair.alike.map(row => row.line), pair.link, ...pair.good])];
    const claiming = lines.filter(claimsFeeling);
    expect(claiming.length).toBeGreaterThan(15);
    for (const line of claiming) expect(may.test(line), line).toBe(true);
  });
});

it('a feeling said not to be there is not there, and one in another script is not judged', () => {
  expect(borrowsFeeling('달리기도 졸업도 같은 걱정이에요.', ['걱정하지 마세요. 그냥 뛰세요', AFTER])).toBe(true);
  expect(borrowsFeeling('달리기도 졸업도 같은 걱정이에요.', ['뛰다가 다칠까 봐 걱정된다', AFTER])).toBe(false);
  expect(borrowsFeeling('달리기도 졸업도 같은 걱정이에요.', ['走るのがこわい', AFTER])).toBe(false);
});

it('that something came back from months ago is news, alike or not', () => {
  expect(onlyAlike('이 산책은 두어 달 전 저장한 길과 이어져요.')).toBe(false);
  expect(onlyAlike('이 산책은 저장한 길과 이어져요.')).toBe(true);
});

it('names what a text is about, never "this post"; a thing or a person may be this one', () => {
  for (const line of ['이 글은 졸업한 사람한테도 맞아요.', 'This post says anyone can run.', 'Maybe the point of this article is the shoes.']) expect(pointsAtText(line), line).toBe(true);
  for (const line of ['이 사진 속 신발을 신어 보면 어때요?', '글을 이어서 써 보면 어때요?', 'Maybe this week is the week to run.']) expect(pointsAtText(line), line).toBe(false);
});

it('tells every writer, and says why when it asks again', () => {
  for (const text of [LINE_BAR_RULES, SAVE_REACTION_SYSTEM_INSTRUCTION, HUNCH_SYSTEM_INSTRUCTION]) {
    expect(text).toContain('two saves called alike and left there');
    expect(text).toContain('a feeling or stance given to a save whose own words do not show it');
  }
  expect(SAVE_REACTION_SYSTEM_INSTRUCTION).not.toContain('what the two hold in common');
  const asked = (refused?: string) => JSON.stringify(buildSaveReactionRequest({ preferredLocale: 'ko-KR', save: { id: 's', savedOn: '2026-12-29', material: RUN }, recent: [], earlierCount: 4, ...(refused ? { refused } : {}) }).contents);
  for (const issue of ['borrowed_feeling', 'only_alike', 'points_at_text'] as const) {
    expect(usesDash(lineBarFeedback(issue))).toBe(false);
    expect(asked(issue)).not.toBe(asked('other'));
  }
});
