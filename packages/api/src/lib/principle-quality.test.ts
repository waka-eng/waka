/** A PRINCIPLE IN THE PERSON'S OWN NOUNS (insight goal, phase 5, 2026-11-28).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The gates are pure. */
import { describe, expect, it } from 'vitest';
import { hangulStem, planTokens, principleGateTexts, principleRepairInput, principleRepairNote, principleVoiceIssue, properNouns } from './principle-quality.js';
import { PRINCIPLE_DISTILL_CONTEXT_MAX, PRINCIPLE_INPUT_LIMITS, PRINCIPLE_SAVE_LIMITS, renderPrincipleDistillContext } from './principle-input.js';
import type { DistillPrinciplesInput } from './model-provider.js';
import { usesDash } from './top-of-mind-quality.js';

const saves = ['I take the stairs at work so I can think.', 'The walk to the station is the only time my head is quiet.'];

describe('principleVoiceIssue', () => {
  it('keeps a rule that names something from the saves behind it', () => {
    expect(principleVoiceIssue('Before a hard decision, take the stairs or the walk to the station first.', saves, 'en-US')).toBeNull();
    expect(principleVoiceIssue('Think on your feet: walking first, deciding after.', saves, 'en-US')).toBeNull();
  });

  it('refuses a rule that would fit anyone, and a horoscope in stock words', () => {
    expect(principleVoiceIssue('Make space for reflection before you decide.', saves, 'en-US')).toEqual({ reason: 'names_nothing' });
    expect(principleVoiceIssue('Stay true to yourself when the stairs feel long.', saves, 'en-US'))
      .toEqual({ reason: 'stock_phrase', tokens: ['Stay true to yourself'] });
    expect(principleVoiceIssue('Embrace growth on the walk to the station.', saves, 'en-US')?.reason).toBe('stock_phrase');
    expect(principleVoiceIssue('These saves suggest you take the stairs.', saves, 'en-US')?.reason).toBe('stock_phrase');
  });

  it('refuses dashes as punctuation, and judges only its own words, never a quote of theirs', () => {
    expect(principleVoiceIssue('Take the stairs — then decide.', saves, 'en-US')).toEqual({ reason: 'dash' });
    expect(principleVoiceIssue('Take the stairs - then decide.', saves, 'en-US')).toEqual({ reason: 'dash' });
    expect(principleVoiceIssue('Take the stairs first, as in "trust the process" — your words.', saves, 'en-US')).toEqual({ reason: 'dash' });
    expect(principleVoiceIssue('Take the stairs first, "trust the process" as you put it.', saves, 'en-US')).toBeNull();
  });

  it('holds Korean to the founder rule, and stays silent across scripts or without saves to name', () => {
    expect(principleVoiceIssue('결정하기 전에 계단을 먼저 오릅니다.', ['계단을 오르며 생각해요.'], 'ko-KR'))
      .toEqual({ reason: 'korean_style', tokens: ['오릅니다'] });
    expect(principleVoiceIssue('당신의 계단을 먼저 오르기.', ['계단을 오르며 생각해요.'], 'ko-KR')?.reason).toBe('korean_style');
    expect(principleVoiceIssue('결정하기 전에 계단을 먼저 올라 보기.', ['계단을 오르며 생각해요.'], 'ko-KR')).toBeNull();
    // A Korean principle of English saves cannot repeat their words.
    expect(principleVoiceIssue('결정하기 전에 먼저 걸어 보기.', saves, 'ko-KR')).toBeNull();
    // Nothing shown behind its signals (a review answer, say): nothing to name.
    expect(principleVoiceIssue('Make space for reflection before you decide.', [], 'en-US')).toBeNull();
  });
});

describe('their nouns, in Korean and without names', () => {
  it('meets a Korean noun across its particles, and may leave a conjugated act apart', () => {
    expect(hangulStem('책은')).toBe('책');
    expect(hangulStem('집에서는')).toBe('집');
    expect(principleVoiceIssue('결정하기 전에 책을 먼저 펴 보기.', ['책은 늘 가방에 있어요.'], 'ko-KR')).toBeNull();
    expect(principleVoiceIssue('바쁜 날일수록 집으로 먼저 돌아가기.', ['집에서 쉬는 저녁이 좋아요.'], 'ko-KR')).toBeNull();
    expect(principleVoiceIssue('결정은 천천히 내리기.', ['집에서 쉬는 저녁이 좋아요.'], 'ko-KR')).toEqual({ reason: 'names_nothing' });
  });

  it('counts only ordinary words: a proper noun in a save is not one of their nouns', () => {
    const olle = ['Walked the Jeju Olle trail alone in March.'];
    expect([...properNouns(olle)].sort()).toEqual(['jeju', 'march', 'olle']);
    expect(principleVoiceIssue('Walk a long trail alone before a big choice.', olle, 'en-US')).toBeNull();
    expect(principleVoiceIssue('Go back to Jeju before a big choice.', olle, 'en-US')).toEqual({ reason: 'names_nothing' });
    // Saves that offer only names give the gate nothing to ask for.
    expect(principleVoiceIssue('Go somewhere quiet before a big choice.', ['Again with Minji and Jiho.'], 'en-US')).toBeNull();
    expect([...properNouns(['Again with Minji and Jiho.'])].sort()).toEqual(['jiho', 'minji']);
    // Not names: a title's words, a heading, a bullet, Title Case, the word after an ellipsis.
    expect(properNouns([{ text: 'Walking The Jeju Olle Trail', title: true }])).toEqual(new Set());
    expect(properNouns(['# Packing For Jeju', '- Ferry tickets for Jeju', 'Notes On The Olle Route And Weather'])).toEqual(new Set());
    expect(properNouns(['We walked a while… Ferries were late.'])).toEqual(new Set());
    expect(principleVoiceIssue('Book the ferry to Jeju early.', [{ text: 'Ferry To Jeju', title: true }], 'en-US')).toBeNull();
    // A line whose words are all capitalised gives ordinary words, never names.
    expect(properNouns(['With Minji', 'Rainy Morning Walk', 'Walk of the Day'])).toEqual(new Set());
    expect(principleVoiceIssue('Take the rainy morning walk before deciding.', ['Rainy Morning Walk'], 'en-US')).toBeNull();
    // A sentence's first word is never a name; a capital mid-sentence in mixed case prose is.
    expect([...properNouns(['Jeju Olle changed me.'])]).toEqual(['olle']);
    // The gate may let a name through this way: it never drops a good principle for one.
    expect(principleVoiceIssue('Walk Jeju before deciding.', ['Jeju Olle changed me.'], 'en-US')).toBeNull();
    // A word written in lower case anywhere is an ordinary word.
    expect(properNouns(['Trail notes.', 'The Trail at dawn.', 'a trail']).has('trail')).toBe(false);
  });

  it('reads what the writer was shown: a link title yes, a hostname or file name no', () => {
    const texts = principleGateTexts({ id: 's', createdAt: new Date('2026-11-01'), kind: 'link', text: '', prompt: null, reflections: [],
      attachments: [
        { type: 'link', text: 'A page about glue and lacquer.', title: 'How to mend a ceramic bowl', hostname: 'pottery.example', name: null },
        { type: 'file', text: null, title: null, hostname: null, name: 'kintsugi-notes.pdf' },
      ] });
    expect(texts).toEqual([{ text: 'How to mend a ceramic bowl', title: true }]);
    expect(principleVoiceIssue('Mend the bowl before buying a new one.', texts, 'en-US')).toBeNull();
    expect(principleVoiceIssue('Visit pottery sites before buying.', texts, 'en-US')).toEqual({ reason: 'names_nothing' });
  });

  it("reads only the person's own words: never WAKA's question or a machine's description", () => {
    const texts = principleGateTexts({ id: 's', createdAt: new Date('2026-11-01'), kind: 'note', text: 'The ferry again.',
      prompt: 'What place do you keep going back to?', reflections: [{ question: 'Why does the harbour matter?', answer: 'The gulls.' }],
      attachments: [
        { type: 'image', text: 'Words: last boat 9pm\nImage: a harbour at dusk', title: null, hostname: null, name: null },
        { type: 'audio', text: 'the engine hum', title: null, hostname: null, name: null },
      ] });
    expect(texts.map(row => row.text)).toEqual(['The ferry again.', 'The gulls.', 'last boat 9pm', 'the engine hum']);
    expect(principleVoiceIssue('Go back to the harbour first.', texts, 'en-US')).toEqual({ reason: 'names_nothing' });
  });

  it('refuses the Korean self-help tells', () => {
    for (const statement of ['나 자신에게 솔직한 계단 오르기.', '진정한 나를 찾아 계단 오르기.', '성장을 받아들이며 계단 오르기.', '있는 그대로의 나로 계단 오르기.', '과정을 믿고 계단 오르기.']) {
      expect(principleVoiceIssue(statement, ['계단을 오르며 생각해요.'], 'ko-KR')?.reason, statement).toBe('stock_phrase');
    }
  });
});

describe('a grounded trade-off (audit P0-5)', () => {
  const commute = ['I take the stairs at work, never the lift, so I can think.', 'The walk to the station is the only time my head is quiet.'];

  it('keeps "X over Y" when Y is something their saves show them passing over', () => {
    expect(principleVoiceIssue('Take the stairs over the lift when the meeting can wait.', commute, 'en-US', { over: 'the lift' })).toBeNull();
    expect(principleVoiceIssue('Walk to the station rather than take the lift down to a cab.', commute, 'en-US', { over: 'the lift' })).toBeNull();
  });

  it('refuses a named option the statement does not set against the rule', () => {
    expect(principleVoiceIssue('Prefer the stairs.', commute, 'en-US', { over: 'the lift' })).toEqual({ reason: 'no_alternative' });
    // a contrast marker alone is not enough: Y must be named in the statement
    expect(principleVoiceIssue('Prefer the stairs over anything else.', commute, 'en-US', { over: 'the lift' })).toEqual({ reason: 'no_alternative' });
  });

  it('refuses an option that is only the preferred one negated, or too long to be one option', () => {
    expect(principleVoiceIssue('Take the stairs over not taking the stairs.', commute, 'en-US', { over: 'not taking the stairs' }))
      .toEqual({ reason: 'no_alternative' });
    const long = 'the lift that runs from the lobby to the top floor every few minutes all day long';
    expect(principleVoiceIssue(`Take the stairs over ${long}.`, commute, 'en-US', { over: long })).toEqual({ reason: 'no_alternative' });
  });

  it('refuses an invented alternative: one nothing behind the rule shows', () => {
    expect(principleVoiceIssue('Take the stairs over the escalator.', commute, 'en-US', { over: 'the escalator' }))
      .toEqual({ reason: 'ungrounded_alternative' });
    expect(principleVoiceIssue('Take the stairs, unless the elevator is empty.', commute, 'en-US', { unless: 'the elevator is empty' }))
      .toEqual({ reason: 'ungrounded_alternative' });
  });

  it('grounds the alternative in the cited signal statements too', () => {
    const signals = ['You keep choosing the stairs over the escalator.'];
    expect(principleVoiceIssue('Take the stairs over the escalator.', commute, 'en-US', { over: 'the escalator', signalStatements: signals })).toBeNull();
  });

  it('leaves a one-sided rule as it was when no passed-over option is grounded', () => {
    expect(principleVoiceIssue('Prefer the stairs.', commute, 'en-US', { over: null })).toBeNull();
    expect(principleVoiceIssue('Prefer the stairs.', commute, 'en-US')).toBeNull();
  });

  it('holds Korean contrasts to the same rules', () => {
    const ko = ['회사에서는 엘리베이터 대신 계단을 올라요.', '역까지 걷는 길이 제일 조용해요.'];
    expect(principleVoiceIssue('바쁘지 않은 날엔 엘리베이터보다 계단을 먼저 올라 보기.', ko, 'ko-KR', { over: '엘리베이터' })).toBeNull();
    expect(principleVoiceIssue('계단을 올라 보기.', ko, 'ko-KR', { over: '엘리베이터' })).toEqual({ reason: 'no_alternative' });
    expect(principleVoiceIssue('에스컬레이터보다 계단을 먼저 올라 보기.', ko, 'ko-KR', { over: '에스컬레이터' })).toEqual({ reason: 'ungrounded_alternative' });
    expect(principleVoiceIssue('계단을 올라 보기.', ko, 'ko-KR', { over: null })).toBeNull();
  });
});

describe('principleRepairNote', () => {
  it('says what to change in plain words, with no dash, quoting only the candidate', () => {
    const notes = [
      principleRepairNote(0, { reason: 'names_nothing' }),
      principleRepairNote(1, { reason: 'stock_phrase', tokens: ['Stay true to yourself'] }),
      principleRepairNote(2, { reason: 'dash' }),
      principleRepairNote(0, { reason: 'korean_style', tokens: ['오릅니다'] }),
      principleRepairNote(1, { reason: 'no_alternative' }),
      principleRepairNote(2, { reason: 'ungrounded_alternative' }),
    ];
    expect(notes[0]).toMatch(/^Candidate 1: It names nothing from their saves/);
    // the trade-off notes name only the candidate number, and always leave
    // the one-sided rule as the way out rather than an invented option
    expect(notes[4]).toMatch(/^Candidate 2: Say the option it beats plainly/);
    expect(notes[5]).toMatch(/^Candidate 3: Its passed-over option or exception is not in their saves/);
    for (const note of notes.slice(4)) expect(note).toContain('keep the rule one-sided');
    expect(notes[1]).toContain('Change exactly: "Stay true to yourself".');
    for (const note of notes) expect(usesDash(note)).toBe(false);
  });

  it('keeps the whole repair context within the ceiling, and asks nothing when no note fits', () => {
    const base = (characters: number): DistillPrinciplesInput => ({ profileId: 'p', preferredLocale: 'en-US', currentPrinciples: [], currentEntries: [],
      signals: [{ id: 's1', statement: 'x'.repeat(characters), evidenceCount: 3, firstEvidenceAt: null, lastEvidenceAt: null, tomAppearances: 1 }] });
    const refused = [0, 1, 2].map(index => ({ index, issue: { reason: 'stock_phrase' as const, tokens: ['trust the process'] } }));
    // Signals and saves at their own full budgets: the notes still fit.
    const full = base(PRINCIPLE_INPUT_LIMITS.characters - 400);
    const pad = (input: DistillPrinciplesInput, target: number) => {
      input.saves = [{ signalIds: ['s1'], material: '' }];
      input.saves[0]!.material = 'y'.repeat(target - renderPrincipleDistillContext(input).length);
    };
    pad(full, PRINCIPLE_DISTILL_CONTEXT_MAX - PRINCIPLE_SAVE_LIMITS.repairCharacters);
    expect(renderPrincipleDistillContext(full).length).toBe(PRINCIPLE_DISTILL_CONTEXT_MAX - PRINCIPLE_SAVE_LIMITS.repairCharacters);
    const repaired = principleRepairInput(full, refused)!;
    expect(repaired.repair).toHaveLength(3);
    expect(renderPrincipleDistillContext(repaired).length).toBeLessThanOrEqual(PRINCIPLE_DISTILL_CONTEXT_MAX);
    // At the ceiling already: no repair, never an oversized request.
    const atMax = base(10);
    pad(atMax, PRINCIPLE_DISTILL_CONTEXT_MAX - 40);
    expect(renderPrincipleDistillContext(atMax).length).toBe(PRINCIPLE_DISTILL_CONTEXT_MAX - 40);
    expect(principleRepairInput(atMax, refused)).toBeNull();
    // Each note names the candidate by number and carries no statement.
    expect(repaired.repair![0]).toBe('Candidate 1: It is advice that fits anyone. Drop the stock phrase and say the particular choice their saves show. Change exactly: "trust the process".');
  });
});

describe('principles, not plans (2026-12-11)', () => {
  const ines = ['Studying FAR and REG this spring, and IDES 60 fits around them.', 'The taqueria is page one of my portfolio.'];
  it('refuses course codes and figures outside a quote, for one repair', () => {
    expect(planTokens('Make room for design alongside FAR and REG, with IDES 60 and a portfolio built from the taqueria.'))
      .toEqual(['60', 'FAR', 'REG', 'IDES']);
    expect(principleVoiceIssue('Make room for design alongside FAR and REG, with IDES 60 and a portfolio built from the taqueria.', ines, 'en-US'))
      .toEqual({ reason: 'plan_like', tokens: ['60', 'FAR', 'REG', 'IDES'] });
    expect(principleRepairNote(0, { reason: 'plan_like', tokens: ['60'] })).toMatch(/again and again/);
  });
  it('keeps one acronym as a subject, and a figure inside their own quoted words', () => {
    expect(planTokens('Make signing part of life on the line, learning ASL and teaching the crew the sign for "heard."')).toEqual([]);
    expect(planTokens('Keep the promise in "page 1 is the taqueria".')).toEqual([]);
    expect(planTokens('Stay with people, like holding a baby in the rocking chair, over fixing things.')).toEqual([]);
  });
});
