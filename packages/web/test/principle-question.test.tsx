// @vitest-environment jsdom
/**
 * "IS THIS YOU?" — THE THREE ANSWERS, AND WHEN IT IS ASKED (founder,
 * 2026-12-26). A sentence the system wrote is a question with exactly three
 * controls; each is pressed here and must reach the door that answers it
 * (Law 8: a test must press it). The rules for asking (one at a time, the
 * next on a later opening of home, never after a save) are
 * `lib/principle-question.ts`, tested as the plain functions they are.
 *
 * AFTER A YES, ONE MORE PRESS IF THEY LIKE (goal `principles-find-people`,
 * phase 3): "I knew this" or "I hadn't seen this". It is optional, asked
 * once, and anything else the person does ends it. And the sentence that
 * kept what it was chosen over is the one asked first.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api`'s four writers
 * (`createFeedback`, `answerFeedbackNovelty`, `disputePrinciple`,
 * `updatePrinciple`), because the claim is which one each control calls and
 * with what; the component, its edit state and the visit rules are the
 * shipped ones.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PrincipleQuestion } from '../src/components/PrincipleQuestion';
import { answerFeedbackNovelty, createFeedback, disputePrinciple, updatePrinciple, type ApiFeedback, type ApiPrinciple } from '../src/lib/api';
import { ApiError } from '../src/lib/api/http';
import { heldPrinciples, principleQuestion, principleVisitDone, principleVisitOpened } from '../src/lib/principle-question';

vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(),
  createFeedback: vi.fn(async () => ({})), answerFeedbackNovelty: vi.fn(async () => ({})), disputePrinciple: vi.fn(async () => {}), updatePrinciple: vi.fn(async () => ({})) }));

const row = (id: string, rank: number, proposed = true): ApiPrinciple => ({ id, statement: `Sentence ${id}`, statementRevision: '1', type: 'maxim',
  state: 'held', origin: 'minted', rank, locked: false, heldSince: proposed ? null : '2026-12-01T00:00:00Z', conflictsWithId: null,
  citedSignals: [], createdAt: '2026-12-26T00:00:00Z', ...(proposed ? { proposed: true } : {}) });

let host: HTMLDivElement, root: Root;
const answered = vi.fn(), heard = vi.fn();
const press = async (answer: string) => { await act(async () => { host.querySelector<HTMLButtonElement>(`[data-answer="${answer}"]`)!.click(); }); };
async function mount(variant: 'bubble', locale: 'en-US' | 'ko-KR' = 'en-US') {
  await act(async () => { root.render(<PrincipleQuestion row={row('a', 1)} locale={locale} profileId="p1" variant={variant} onAnswered={answered} onYes={heard} />); });
}
beforeAll(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); vi.clearAllMocks(); principleVisitOpened(); });
afterEach(() => { act(() => root.unmount()); host.remove(); });

/* ONE FORM (founder, 2026-12-27, "이것도 진짜 못생김.."): the Principles place asks in the creature's
   bubble as home does; the `card` form this block also ran against is gone. */
describe.each(['bubble'] as const)('the question as a %s', variant => {
  it('shows the label, the sentence and exactly three controls, in both languages', async () => {
    await mount(variant);
    expect(host.textContent).toContain('Is this you?');
    expect(host.textContent).toContain('Sentence a');
    expect([...host.querySelectorAll('button')].map(button => button.textContent)).toEqual(['Yes', 'Not quite', 'No']);
    await mount(variant, 'ko-KR');
    expect(host.textContent).toContain('내 얘기 같아요?');
    expect([...host.querySelectorAll('button')].map(button => button.textContent)).toEqual(['맞아요', '조금 달라요', '아니에요']);
  });

  it('Yes is the one obvious action: the other two are marked quiet', async () => {
    await mount(variant);
    expect([...host.querySelectorAll('button')].map(button => /--quiet/.test(button.className))).toEqual([false, true, true]);
  });

  it('an answer the network ate says so and goes by itself; one that landed is not called a failure because the list could not be read', async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(createFeedback).mockRejectedValueOnce(new ApiError({ status: 0, message: 'none' }));
      answered.mockRejectedValueOnce(new Error('list'));
      await mount(variant); await press('yes');
      expect(host.querySelector('[role="alert"]')?.textContent).toBe('Not sent yet. Leave this page open and it will send itself.' /* REPLACES 'Not sent yet. It will send itself.': it is held by this page alone, so it goes only while the page is open (2026-12-29) */);
      await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
      expect(createFeedback).toHaveBeenCalledTimes(2); expect(heard).toHaveBeenCalledTimes(1);
      expect(host.querySelector('[role="alert"]')).toBeNull();
      await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
      expect(createFeedback).toHaveBeenCalledTimes(2);
    } finally { vi.useRealTimers(); }
  });

  it('an answer that waits is dropped when they go on to write their own, and their words changed elsewhere are said to be', async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(createFeedback).mockRejectedValueOnce(new ApiError({ status: 503, message: 'busy' }));
      await mount(variant); await press('yes'); await press('not-quite');
      await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
      expect(createFeedback, 'an answer they had left was sent').toHaveBeenCalledTimes(1);
      vi.mocked(updatePrinciple).mockRejectedValueOnce(new ApiError({ status: 409, code: 'principle_revision_conflict', message: 'changed' }));
      const field = host.querySelector('textarea')!;
      await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, 'In my words'); field.dispatchEvent(new Event('input', { bubbles: true })); });
      await press('save');
      expect(host.textContent).toContain('It was changed on another device first.');
      expect(host.querySelector('textarea')!.value).toBe('In my words'); expect(answered).toHaveBeenCalledTimes(1);
      vi.mocked(updatePrinciple).mockRejectedValueOnce(new ApiError({ status: 400, message: 'statement is too long' }));
      await press('save'); expect(host.querySelector('[role="alert"]')?.textContent).toBe('Too long for a principle. Make it shorter.');
    } finally { vi.useRealTimers(); }
  });

  it('Yes says it is theirs', async () => {
    await mount(variant); await press('yes');
    expect(createFeedback).toHaveBeenCalledWith({ targetType: 'principle', targetId: 'a', value: 'true', targetRevision: '1', profile: 'p1' });
    expect(answered).toHaveBeenCalledTimes(1);
  });

  /* 2026-12-29: home turns WAKA to the star, where the yes went. */
  it('a yes is told of once it is saved, and their own wording is one too; a no, or a yes that failed, is not', async () => {
    const again = async () => { act(() => root.unmount()); root = createRoot(host); principleVisitOpened(); heard.mockClear(); await mount(variant); };
    vi.mocked(createFeedback).mockRejectedValueOnce(new Error('offline'));
    await mount(variant); await press('yes');
    expect(heard, 'a yes nobody has was answered').not.toHaveBeenCalled();
    await press('yes'); expect(heard).toHaveBeenCalledTimes(1);
    await again(); await press('no'); expect(heard).not.toHaveBeenCalled();
    await again(); await press('not-quite'); await press('save'); expect(heard).toHaveBeenCalledTimes(1);
  });

  it('Not quite opens the sentence where it stands, and saving their wording is the answer', async () => {
    await mount(variant); await press('not-quite');
    const field = host.querySelector<HTMLTextAreaElement>('textarea')!;
    expect(field.value).toBe('Sentence a');
    expect(createFeedback).not.toHaveBeenCalled();
    expect(answered, 'opening the words is not an answer').not.toHaveBeenCalled();
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, 'In my own words.');
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await press('save');
    expect(updatePrinciple).toHaveBeenCalledWith('a', 'In my own words.', { profile: 'p1', expectedStatementRevision: '1' });
    expect(answered).toHaveBeenCalledTimes(1);
  });

  /* WHAT THEIR OWN WORDS WIN OVER (goal principles-find-people, phase 4). */
  it('Not quite offers one optional line for what the words win over, empty, in both languages; typed, it goes with the save', async () => {
    await mount(variant); await press('not-quite');
    const overs = host.querySelectorAll<HTMLInputElement>('input[data-principle-over]');
    expect(overs, 'the ask stood more than once, or not at all').toHaveLength(1);
    expect(overs[0]!.value, 'WAKA filled the line').toBe('');
    expect(overs[0]!.placeholder).toBe('What does this win over?');
    expect(overs[0]!.required).toBe(false);
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(overs[0]!, ' a big plan ');
      overs[0]!.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await press('save');
    expect(updatePrinciple).toHaveBeenCalledWith('a', 'Sentence a', { profile: 'p1', expectedStatementRevision: '1', chosenOver: 'a big plan' });
    expect(answered).toHaveBeenCalledTimes(1);
    act(() => root.unmount()); root = createRoot(host); principleVisitOpened();
    await mount(variant, 'ko-KR'); await press('not-quite');
    expect(host.querySelector<HTMLInputElement>('input[data-principle-over]')!.placeholder).toBe('뭐 대신 이걸 골라요?');
  });

  it('No says it is not theirs', async () => {
    await mount(variant); await press('no');
    expect(disputePrinciple).toHaveBeenCalledWith('a', '1', 'p1');
    expect(answered).toHaveBeenCalledTimes(1);
  });

  it('an answer that did not save says so and stays a question', async () => {
    vi.mocked(createFeedback).mockRejectedValueOnce(new Error('offline'));
    await mount(variant); await press('yes');
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('Not sent yet. Leave this page open and it will send itself.' /* REPLACES 'Not sent yet. It will send itself.': it is held by this page alone, so it goes only while the page is open (2026-12-29) */);
    expect(answered).not.toHaveBeenCalled();
    expect(principleQuestion([row('a', 1)], 'p1')?.id, 'a failed answer ended the visit').toBe('a');
  });
});

describe('after a yes: I knew this / I hadn\'t seen this', () => {
  const saidYes = async (locale: 'en-US' | 'ko-KR' = 'en-US') => {
    vi.mocked(createFeedback).mockResolvedValueOnce({ id: 'verdict-1' } as ApiFeedback);
    await mount('bubble', locale); await press('yes');
  };

  it('the three answers give way to two quiet ones under the same sentence, in both languages, and the yes is already said', async () => {
    await saidYes();
    expect(answered, 'the yes waited on the second answer').toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain('Sentence a');
    expect(host.textContent, 'it asked "Is this you?" again').not.toContain('Is this you?');
    const buttons = [...host.querySelectorAll('button')];
    expect(buttons.map(button => button.textContent)).toEqual(['I knew this', "I hadn't seen this"]);
    expect(buttons.every(button => /--quiet/.test(button.className)), 'one of the two was made the obvious answer').toBe(true);
    expect(host.textContent, 'a numeral was shown').not.toMatch(/\d/);
    act(() => root.unmount()); root = createRoot(host); principleVisitOpened();
    await saidYes('ko-KR');
    expect([...host.querySelectorAll('button')].map(button => button.textContent)).toEqual(['알던 거예요', '처음 알았어요']);
  });

  it.each(['knew', 'new'] as const)('one press says "%s" about their own yes, and it is over', async novelty => {
    await saidYes(); await press(novelty);
    expect(answerFeedbackNovelty).toHaveBeenCalledWith('verdict-1', novelty);
    expect(answerFeedbackNovelty).toHaveBeenCalledTimes(1);
    expect(principleQuestion([row('b', 2)], 'p1'), 'something else was asked in the same visit').toBeNull();
  });

  /* The second answer is a measure of ours, so it is never the last thing (first-week audit, 2026-12-28). */
  it.each(['knew', 'new'] as const)('after "%s" the same bubble goes on to where the yes leads, with one row, and a press opens it', async novelty => {
    const run = vi.fn(), onward = { of: 'But this day went another way', says: 'So hungry I ate at the counter.', row: { label: 'See it beside the principle', run } };
    vi.mocked(createFeedback).mockResolvedValueOnce({ id: 'verdict-1' } as ApiFeedback);
    await act(async () => { root.render(<PrincipleQuestion row={row('a', 1)} locale="en-US" profileId="p1" onAnswered={answered} onward={onward} />); });
    await press('yes');
    expect(host.textContent, 'two things were asked at once').not.toContain(onward.says);
    await press(novelty);
    expect(answerFeedbackNovelty).toHaveBeenCalledWith('verdict-1', novelty);
    expect(principleQuestion([row('b', 2)], 'p1')?.id, 'the bubble was taken away').toBe('a');
    expect(host.textContent).toContain(onward.of); expect(host.textContent).toContain(onward.says);
    const buttons = [...host.querySelectorAll('button')];
    expect(buttons.map(button => button.textContent)).toEqual([onward.row.label]);
    await act(async () => buttons[0]!.click());
    expect(run).toHaveBeenCalledTimes(1);
    expect(principleQuestion([row('b', 2)], 'p1')).toBeNull();
  });

  it('is held for the visit and by the other place that asks, whatever the list now says', async () => {
    await saidYes();
    expect(principleQuestion([row('a', 1, false), row('b', 2)], 'p1')?.id, 'the next sentence was asked over the second answer').toBe('a');
    /* The other place mounts the same sentence and shows the same step. */
    const other = document.createElement('div'); document.body.appendChild(other); const second = createRoot(other);
    await act(async () => { second.render(<PrincipleQuestion row={row('a', 1, false)} locale="en-US" profileId="p1" variant="bubble" onAnswered={answered} />); });
    expect([...other.querySelectorAll('button')].map(button => button.dataset.answer)).toEqual(['knew', 'new']);
    act(() => second.unmount()); other.remove();
  });

  it('never blocks: a press anywhere else, or Escape, ends it with nothing sent', async () => {
    await saidYes();
    await act(async () => { document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })); });
    expect(principleQuestion([row('b', 2)], 'p1')).toBeNull();
    expect(answerFeedbackNovelty).not.toHaveBeenCalled();
    act(() => root.unmount()); root = createRoot(host); principleVisitOpened();
    await saidYes();
    await act(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); });
    expect(principleQuestion([row('b', 2)], 'p1')).toBeNull();
    expect(answerFeedbackNovelty).not.toHaveBeenCalled();
  });

  it('a press inside the bubble does not end it, and it is not asked again on the next opening', async () => {
    await saidYes();
    await act(async () => { host.querySelector('.waka-ask-words')!.dispatchEvent(new Event('pointerdown', { bubbles: true })); });
    expect(principleQuestion([], 'p1')?.id).toBe('a');
    principleVisitOpened();
    expect(principleQuestion([row('a', 1, false)], 'p1'), 'the second answer was asked twice').toBeNull();
  });

  it('a second answer that did not save says so and can be pressed again', async () => {
    vi.mocked(answerFeedbackNovelty).mockRejectedValueOnce(new Error('offline'));
    await saidYes(); await press('new');
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('Not sent yet. Leave this page open and it will send itself.' /* REPLACES 'Not sent yet. It will send itself.': it is held by this page alone, so it goes only while the page is open (2026-12-29) */);
    await press('new');
    expect(answerFeedbackNovelty).toHaveBeenCalledTimes(2);
    expect(principleQuestion([], 'p1')).toBeNull();
  });

  it('their own words and a no are not followed by it', async () => {
    await mount('bubble'); await press('no');
    expect(host.querySelector('[data-answer="new"]')).toBeNull();
    expect(principleQuestion([row('b', 2)], 'p1')).toBeNull();
  });
});

describe('which sentence is asked, and when', () => {
  it('asks the sentence that kept what it was chosen over before a one-sided one, then by rank', () => {
    const sharp = { ...row('sharp', 5), chosenOver: 'the platform' };
    expect(principleQuestion([row('a', 1), sharp, { ...row('sharper', 4), chosenOver: 'a big team' }, row('held', 0, false)], 'p1')?.id).toBe('sharper');
    principleVisitOpened();
    expect(principleQuestion([row('a', 1), sharp], 'p1')?.id).toBe('sharp');
    principleVisitOpened();
    expect(principleQuestion([row('b', 2), row('a', 1)], 'p1')?.id, 'with no trade-off kept, rank decides as before').toBe('a');
  });

  it('asks one at a time, lowest rank first, and keeps what the person holds apart', () => {
    const rows = [row('held', 1, false), row('b', 3), row('a', 2)];
    expect(principleQuestion(rows, 'p1')?.id).toBe('a');
    expect(heldPrinciples(rows).map(item => item.id)).toEqual(['held']);
  });

  it('after an answer the next one waits for the next opening of home', () => {
    expect(principleQuestion([row('a', 1), row('b', 2)], 'p1')?.id).toBe('a');
    principleVisitDone('p1');
    expect(principleQuestion([row('b', 2)], 'p1'), 'the next question came up right after the answer').toBeNull();
    principleVisitOpened();
    expect(principleQuestion([row('b', 2)], 'p1')?.id).toBe('b');
  });

  it('keeps asking the same sentence through a visit, even when another arrives ahead of it', () => {
    expect(principleQuestion([row('b', 2)], 'p1')?.id).toBe('b');
    expect(principleQuestion([row('a', 1), row('b', 2)], 'p1')?.id).toBe('b');
  });

  it('asks nothing of a person who holds everything they have', () => {
    expect(principleQuestion([row('held', 1, false)], 'p1')).toBeNull();
  });
});
