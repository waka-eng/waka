// @vitest-environment jsdom
/**
 * "IS THIS YOU?" — THE THREE ANSWERS, AND WHEN IT IS ASKED (founder,
 * 2026-12-26). A sentence the system wrote is a question with exactly three
 * controls; each is pressed here and must reach the door that answers it
 * (Law 8: a test must press it). The rules for asking (one at a time, the
 * next on a later opening of home, never after a save) are
 * `lib/principle-question.ts`, tested as the plain functions they are.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api`'s three writers
 * (`createFeedback`, `disputePrinciple`, `updatePrinciple`), because the
 * claim is which one each control calls and with what; the component, its
 * edit state and the visit rules are the shipped ones.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { PrincipleQuestion } from '../src/components/PrincipleQuestion';
import { createFeedback, disputePrinciple, updatePrinciple, type ApiPrinciple } from '../src/lib/api';
import { heldPrinciples, principleQuestion, principleVisitDone, principleVisitOpened } from '../src/lib/principle-question';

vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(),
  createFeedback: vi.fn(async () => ({})), disputePrinciple: vi.fn(async () => {}), updatePrinciple: vi.fn(async () => ({})) }));

const row = (id: string, rank: number, proposed = true): ApiPrinciple => ({ id, statement: `Sentence ${id}`, statementRevision: '1', type: 'maxim',
  state: 'held', origin: 'minted', rank, locked: false, heldSince: proposed ? null : '2026-12-01T00:00:00Z', conflictsWithId: null,
  citedSignals: [], createdAt: '2026-12-26T00:00:00Z', ...(proposed ? { proposed: true } : {}) });

let host: HTMLDivElement, root: Root;
const answered = vi.fn();
const press = async (answer: string) => { await act(async () => { host.querySelector<HTMLButtonElement>(`[data-answer="${answer}"]`)!.click(); }); };
async function mount(variant: 'bubble', locale: 'en-US' | 'ko-KR' = 'en-US') {
  await act(async () => { root.render(<PrincipleQuestion row={row('a', 1)} locale={locale} profileId="p1" variant={variant} onAnswered={answered} />); });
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
    expect(host.textContent).toContain('맞는 것 같아요?');
    expect([...host.querySelectorAll('button')].map(button => button.textContent)).toEqual(['맞아요', '조금 달라요', '아니에요']);
  });

  it('Yes is the one obvious action: the other two are marked quiet', async () => {
    await mount(variant);
    expect([...host.querySelectorAll('button')].map(button => /--quiet/.test(button.className))).toEqual([false, true, true]);
  });

  it('Yes says it is theirs', async () => {
    await mount(variant); await press('yes');
    expect(createFeedback).toHaveBeenCalledWith({ targetType: 'principle', targetId: 'a', value: 'true', targetRevision: '1', profile: 'p1' });
    expect(answered).toHaveBeenCalledTimes(1);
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

  it('No says it is not theirs', async () => {
    await mount(variant); await press('no');
    expect(disputePrinciple).toHaveBeenCalledWith('a', '1', 'p1');
    expect(answered).toHaveBeenCalledTimes(1);
  });

  it('an answer that did not save says so and stays a question', async () => {
    vi.mocked(createFeedback).mockRejectedValueOnce(new Error('offline'));
    await mount(variant); await press('yes');
    expect(host.querySelector('[role="alert"]')?.textContent).toBe('Couldn’t save your answer.');
    expect(answered).not.toHaveBeenCalled();
    expect(principleQuestion([row('a', 1)], 'p1')?.id, 'a failed answer ended the visit').toBe('a');
  });
});

describe('which sentence is asked, and when', () => {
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
