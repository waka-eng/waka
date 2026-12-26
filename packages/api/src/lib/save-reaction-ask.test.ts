import { describe, expect, it } from 'vitest';
import { buildSaveReactionRequest, parseSaveReaction } from '../queue/gemini.js';
import { gateSaveReactionAsk } from './save-reaction-gates.js';
import { pickedAnswer } from './save-reactions.js';

/* ONE QUESTION, OR NONE (founder, 2026-12-06): a question is asked only when
   it is concrete, contrastive and answerable with one press; anything less
   is not asked at all, and the line stands without it. */
const ground = 'Photo of a one-room cabin a carpenter built alone in Hokkaido, snow on the roof.';
const line = 'A whole cabin built by one carpenter.';
const anchor = 'cabin';

describe('gateSaveReactionAsk', () => {
  it('asks a concrete question that tells two readings apart', () => {
    expect(gateSaveReactionAsk({ question: 'The cabin itself, or that he built it alone?', options: ['The cabin itself', 'Building it alone'] }, { ground, line, anchor }))
      .toEqual({ question: 'The cabin itself, or that he built it alone?', options: ['The cabin itself', 'Building it alone'] });
  });

  it('asks nothing when the model asked nothing', () => {
    expect(gateSaveReactionAsk(null, { ground, line, anchor })).toBeNull();
    expect(gateSaveReactionAsk(undefined, { ground, line, anchor })).toBeNull();
  });

  it.each([
    ['why did you save', 'Why did you save the cabin?'],
    ['what made it matter', 'What made the cabin matter to you?'],
    ['how it makes you feel', 'How does the cabin make you feel?'],
    ['tell me more', 'Tell me more about the cabin?'],
    ['what drew you', 'What drew you to the cabin?'],
  ])('refuses the survey question: %s', (_name, question) => {
    expect(gateSaveReactionAsk({ question, options: ['The cabin itself', 'Building it alone'] }, { ground, line, anchor })).toBeNull();
  });

  it('refuses a question that names nothing in the save', () => {
    expect(gateSaveReactionAsk({ question: 'Is it the mood, or the idea?', options: ['The mood', 'The idea'] }, { ground, line, anchor })).toBeNull();
  });

  it('refuses a second question after a line that already asks one', () => {
    expect(gateSaveReactionAsk({ question: 'The cabin, or the snow?', options: ['The cabin', 'The snow'] }, { ground, line: 'Would you live in that cabin?', anchor })).toBeNull();
  });

  it('refuses options that are not distinct readings', () => {
    const context = { ground, line, anchor };
    expect(gateSaveReactionAsk({ question: 'The cabin, or the snow?', options: ['The cabin', 'the cabin'] }, context)).toBeNull();
    expect(gateSaveReactionAsk({ question: 'The cabin, or the snow?', options: ['The cabin', 'The cabin in snow'] }, context)).toBeNull();
    expect(gateSaveReactionAsk({ question: 'The cabin, or the snow?', options: ['The cabin', 'Something else'] }, context)).toBeNull();
    expect(gateSaveReactionAsk({ question: 'The cabin, or the snow?', options: ['The cabin'] }, context)).toBeNull();
  });

  it('refuses numerals, dashes, horoscopes and over-long parts', () => {
    const context = { ground, line, anchor };
    expect(gateSaveReactionAsk({ question: 'The cabin, or the 2 rooms?', options: ['The cabin', 'The rooms'] }, context)).toBeNull();
    expect(gateSaveReactionAsk({ question: 'The cabin — or the snow?', options: ['The cabin', 'The snow'] }, context)).toBeNull();
    expect(gateSaveReactionAsk({ question: 'The cabin, or the snow?', options: ['The cabin', 'You value solitude'] }, context)).toBeNull();
    expect(gateSaveReactionAsk({ question: 'The cabin, or the snow?', options: ['The cabin', 'The snow on the roof of a cabin far away'] }, context)).toBeNull();
    expect(gateSaveReactionAsk({ question: `The cabin, or ${'the snow and '.repeat(8)}the roof?`, options: ['The cabin', 'The snow'] }, context)).toBeNull();
  });

  it('keeps a Korean question with a Korean line', () => {
    const ko = { ground: '홋카이도에서 목수가 혼자 지은 오두막 사진', line: '목수 혼자 지은 오두막이네요.', anchor: '오두막' };
    expect(gateSaveReactionAsk({ question: '오두막 자체예요, 혼자 지었다는 점이에요?', options: ['오두막 자체', '혼자 지은 점'] }, ko))
      .toEqual({ question: '오두막 자체예요, 혼자 지었다는 점이에요?', options: ['오두막 자체', '혼자 지은 점'] });
  });

  it('refuses a question in another language than the line', () => {
    expect(gateSaveReactionAsk({ question: '오두막 자체예요, 혼자 지었다는 점이에요?', options: ['오두막 자체', '혼자 지은 점'] }, { ground, line, anchor })).toBeNull();
  });
});

describe('pickedAnswer', () => {
  const ask = { question: 'The cabin itself, or that he built it alone?', options: ['The cabin itself', 'Building it alone'] };
  it('keeps the offered options with the question, so the pick reads as a nod', () => {
    expect(pickedAnswer(ask, 1)).toEqual({ question: 'The cabin itself, or that he built it alone? [The cabin itself / Building it alone]', answer: 'Building it alone' });
  });
  it('answers nothing that was not offered or not open', () => {
    expect(pickedAnswer(ask, 2)).toBeNull();
    expect(pickedAnswer(ask, -1)).toBeNull();
    expect(pickedAnswer(null, 0)).toBeNull();
  });
});

describe('the save reaction contract', () => {
  it('asks the model for readings and a nullable question', () => {
    const request = buildSaveReactionRequest({ preferredLocale: 'en-US', save: { id: 'a', savedOn: '2026-12-06', material: ground }, recent: [], earlierCount: 4 });
    const schema = request.generationConfig?.responseSchema as { required: string[]; properties: Record<string, { nullable?: boolean }> };
    expect(schema.required).toEqual(expect.arrayContaining(['readings', 'ask']));
    expect(schema.properties.ask?.nullable).toBe(true);
    expect(request.systemInstruction?.parts?.[0]?.text).toMatch(/Ask ONLY when those readings genuinely diverge/);
  });

  it('keeps the line when the question is malformed, and drops only the question', () => {
    expect(parseSaveReaction({ line, anchor, connectsTo: [], readings: ['The cabin'], ask: { question: 'The cabin?', options: ['only one'] } }))
      .toEqual({ line, anchor, connectsTo: [], readings: [], why: null, stance: null, ask: null, links: [] });
    expect(parseSaveReaction({ line, anchor, connectsTo: [] })).toEqual({ line, anchor, connectsTo: [], readings: [], why: null, stance: null, ask: null, links: [] });
  });

  it('keeps a well-formed why apart from the question, and drops a malformed one alone', () => {
    const why = 'someone living inside the thing they made with their own hands';
    expect(parseSaveReaction({ line, anchor, connectsTo: [], readings: ['The cabin', 'The quiet'], why, ask: null }).why).toBe(why);
    const short = parseSaveReaction({ line, anchor, connectsTo: [], readings: ['The cabin', 'The quiet'], why: 'hands', ask: null });
    expect(short.why).toBeNull();
    expect(short.readings).toEqual(['The cabin', 'The quiet']);
    expect((buildSaveReactionRequest({ preferredLocale: 'en-US', save: { id: 'a', savedOn: '2026-12-06', material: ground }, recent: [], earlierCount: 4 }).generationConfig?.responseSchema as { required: string[] }).required).toContain('why');
  });
  it('reads the stance on its own: one of three words or none, never costing the line', () => {
    expect(parseSaveReaction({ line, anchor, connectsTo: [], stance: 'did' }).stance).toBe('did');
    expect(parseSaveReaction({ line, anchor, connectsTo: [], stance: 'loves' })).toMatchObject({ line, stance: null });
    expect((buildSaveReactionRequest({ preferredLocale: 'en-US', save: { id: 'a', savedOn: '2026-12-06', material: ground }, recent: [], earlierCount: 4 }).generationConfig?.responseSchema as { required: string[] }).required).toContain('stance');
  });
});
