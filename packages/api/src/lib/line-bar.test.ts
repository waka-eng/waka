/** THE BAR EVERY LINE IS HELD TO, THE PART CODE CAN HOLD (2026-12-28).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The check is pure. The people
 * are invented; the first two lines are short quotes of what the founder saw. */
import { describe, expect, it } from 'vitest';
import { beforeLineBar, LINE_BAR_RULES, LINE_BAR_SINCE, lineBarFeedback, lineBarIssue } from './line-bar.js';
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

  it('passes a thought put on the table, in both languages, as a statement, an offer or a question that carries it', () => {
    expect(lineBarIssue('코딩 스터디도 드럼처럼 기다려 줄 사람이 먼저고, 실력은 그다음일지도 몰라요.', [study, drums])).toBeNull();
    expect(lineBarIssue('What if the rail is the first drawing of your own kitchen?', [rail, dream])).toBeNull();
  });
  it('refuses one save said again', () => {
    expect(lineBarIssue('Built a light rail for the kitchen so I can see fire, hold and 86.', [rail, dream])).toBe('one_save');
  });
  it('does not count a save in another script against the line', () => {
    expect(lineBarIssue('드럼이 기다려 준 것처럼, 주방도 먼저 기다려 주면 어때요?', [drums, rail])).toBeNull();
  });
});

it('says what each refusal means, without dashes, and gives writers the same bar', () => {
  for (const issue of ['surface', 'invitation', 'template', 'verdict', 'names_no_save', 'one_save', 'bare_question'] as const) expect(usesDash(lineBarFeedback(issue))).toBe(false);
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
