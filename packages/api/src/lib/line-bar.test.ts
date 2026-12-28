/** THE BAR EVERY LINE IS HELD TO, THE PART CODE CAN HOLD (2026-12-28).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The check is pure. The people
 * are invented; the first two lines are short quotes of what the founder saw. */
import { describe, expect, it } from 'vitest';
import { beforeLineBar, leavesForeignWord, pointsAtNothing, LINE_BAR_RULES, LINE_BAR_SINCE, lineBarFeedback, lineBarIssue } from './line-bar.js';
import { usesDash } from './top-of-mind-quality.js';

const study = { id: 'a', texts: ['선배가 코딩 스터디 같이 하자는데 실력 좀 늘면 간다고 함'] };
const drums = { id: 'b', texts: ['합주 때 내가 틀렸는데 드럼이 기다려줬다'] };
const rail = { id: 'c', texts: ['Built a light rail for the kitchen so I can see fire, hold and 86 without hearing them'] };
const dream = { id: 'd', texts: ['One day a kitchen of my own'] };

describe('lineBarIssue', () => {
  it.each([
    ["실리콘밸리에 한국어가 들리길 바라면서, 'Find your people'은 영어로 적어 두었어요.", 'surface'],
    ['Want to chat about what’s on your mind?', 'invitation'],
    ['You saved three things about the kitchen.', 'surface'],
    ['Something from last week keeps coming back.', 'template'],
    ['지난주 일이 자꾸 떠오르나 봐요.', 'template'],
    ['You are someone who builds a rail for everyone.', 'verdict'],
    ['A quiet life is taking root somewhere.', 'names_no_save'],
    ['Which rail?', 'bare_question'],
  ])('refuses %s', (line, issue) => { expect(lineBarIssue(line, [rail, dream])).toBe(issue); });

  it('refuses an English word left in a Korean sentence, and keeps a name or a quoted word', () => {
    expect(lineBarIssue('드럼은 기다려 주는데 실력만은 growing이라고 믿어요.', [study, drums])).toBe('foreign_word');
    expect(leavesForeignWord('드럼이 기다려 준 자리가 Rust 스터디보다 먼저일지도 몰라요.')).toBe(false);
    expect(leavesForeignWord('“growing”이라는 말은 드럼 옆에서 더 쉬울지도 몰라요.')).toBe(false);
    expect(leavesForeignWord("'growing'이라는 말은 드럼 옆에서 더 쉬울지도 몰라요.")).toBe(false);
    expect(leavesForeignWord('What if the rail is the first drawing?')).toBe(false);
  });
  it('passes a thought put on the table, in both languages, as a statement, an offer or a question that carries it', () => {
    expect(lineBarIssue('코딩 스터디도 드럼처럼 기다려 줄 사람이 먼저고, 실력은 그다음일지도 몰라요.', [study, drums])).toBeNull();
    expect(lineBarIssue('What if the rail is the first drawing of your own kitchen?', [rail, dream])).toBeNull();
  });
  it.each([
    ['코딩 스터디에 나가기보다 여기 그 방을 여는 게 먼저일지도 몰라요.', true],
    ['그 방이 먼저일지도 몰라요.', true],
    ['Maybe opening those rooms comes before the study group.', true],
    ['그 사람이 먼저일지도 몰라요.', true],
    ['합주실을 하루만 열면 그 합주실이 스터디가 될지도 몰라요.', false],
    ['드럼이 기다려 줬으니까 그 사람한테 먼저 물어봐도 될지도 몰라요.', false],
    ['스터디는 이번 주보다 이 겨울에 시작하는 게 나을지도 몰라요.', false],
    ['Maybe the study group can start this week.', false],
    ['Maybe the drummer who waited is the person to ask, and this way you start sooner.', false],
  ])('a thing pointed at must have been named: %s', (line, pointed) => { expect(pointsAtNothing(line)).toBe(pointed); });
  it('refuses one save said again', () => {
    expect(lineBarIssue('Built a light rail for the kitchen so I can see fire, hold and 86.', [rail, dream])).toBe('one_save');
  });
  it('does not count a save in another script against the line', () => {
    expect(lineBarIssue('드럼이 기다려 준 것처럼, 주방도 먼저 기다려 주면 어때요?', [drums, rail])).toBeNull();
  });
});

it('says what each refusal means, without dashes, and gives writers the same bar', () => {
  for (const issue of ['surface', 'invitation', 'template', 'verdict', 'names_no_save', 'one_save', 'bare_question', 'foreign_word', 'points_at_nothing'] as const) expect(usesDash(lineBarFeedback(issue))).toBe(false);
  expect(LINE_BAR_RULES).toContain('PUT A THOUGHT ON THE TABLE');
  expect(LINE_BAR_RULES).toContain('never about the person');
});

it('replaces only a lead written before the bar, and only once the bar has begun', () => {
  const before = new Date(LINE_BAR_SINCE.getTime() - 1), after = new Date(LINE_BAR_SINCE.getTime() + 1);
  expect(beforeLineBar(before, after)).toBe(true);
  expect(beforeLineBar(before, before)).toBe(false);
  expect(beforeLineBar(after, after)).toBe(false);
  expect(beforeLineBar(null, after)).toBe(false);
});
