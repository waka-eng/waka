import { describe, expect, it } from 'vitest';
import { hangulVerbForm, readingQualityIssue, readingSpecificityIssue, reusesConcreteSourceWord, reviewReadingEntries, sameStem, type TopOfMindQualityContext } from './top-of-mind-quality.js';
import { buildTopOfMindReviewRequest } from '../queue/gemini.js';
import { goodReadings, horoscopeReadings, type SpecificReadingFixture } from '../../test/fixtures/specific-readings.js';
import type { TopOfMindReviewInput } from './model-provider.js';

/* SPECIFIC OR SILENT (insight goal, phase 2). The deterministic half of the
   gate runs over the fixture set: it must pass every good reading and catch
   the horoscopes that name nothing from their saves. The ones that echo a
   save's word while saying nothing particular are left to the reviewer. */

/** One signal per save, each its own original, so the reading is cited by
 * every save and only the specificity check decides. */
function contextFor(fixture: SpecificReadingFixture): { context: TopOfMindQualityContext; citedSignalIds: string[] } {
  const ids = fixture.saves.map((_, index) => `${fixture.id}-${index}`);
  return {
    citedSignalIds: ids.map(id => `signal-${id}`),
    context: {
      locale: fixture.locale,
      signalOrigins: new Map(ids.map(id => [`signal-${id}`, [id]])),
      sourceTexts: new Map(ids.map((id, index) => [id, [fixture.saves[index]!]])),
    },
  };
}

/** The whole deterministic gate: today's `readingQualityIssue` (language,
 * two originals, not a copy) and then the concrete-word pre-check. */
const issue = (fixture: SpecificReadingFixture) => {
  const { context, citedSignalIds } = contextFor(fixture);
  const entry = { body: fixture.reading, citedSignalIds };
  return readingQualityIssue(entry, context) ?? readingSpecificityIssue(entry, context);
};

describe('the fixture set itself', () => {
  it('holds 20 good readings and 20 horoscopes, in English and Korean, each resting on two or more saves', () => {
    expect(goodReadings).toHaveLength(20);
    expect(horoscopeReadings).toHaveLength(20);
    for (const set of [goodReadings, horoscopeReadings]) {
      expect(set.filter(f => f.locale === 'ko-KR').length).toBeGreaterThanOrEqual(5);
      for (const fixture of set) expect(fixture.saves.length).toBeGreaterThanOrEqual(2);
    }
    expect(new Set([...goodReadings, ...horoscopeReadings].map(f => f.id)).size).toBe(40);
  });

  it('keeps reading copy free of dash punctuation and of retired Korean words', () => {
    for (const { reading } of [...goodReadings, ...horoscopeReadings]) {
      expect(reading).not.toMatch(/[—–]|\s-\s/u);
      expect(reading).not.toMatch(/영감|시그널|신호|노트|간직|리뷰|당신|메모리|니다[.!?]?$/u);
    }
  });
});

describe('the deterministic pre-check over the fixtures', () => {
  it.each(goodReadings.map(f => [f.id, f] as const))('passes the good reading %s', (_, fixture) => {
    expect(issue(fixture)).toBeNull();
  });

  it.each(horoscopeReadings.filter(f => f.deterministic === 'caught').map(f => [f.id, f] as const))(
    'rejects the horoscope %s as generic', (_, fixture) => {
      expect(issue(fixture)).toBe('generic');
    });

  it('catches at least 15 of the 20 horoscopes, and names the ones it cannot see', () => {
    const caught = horoscopeReadings.filter(f => issue(f) === 'generic').map(f => f.id);
    const slips = horoscopeReadings.filter(f => issue(f) === null).map(f => f.id);
    expect(caught.length).toBeGreaterThanOrEqual(15);
    // Each slip echoes a save's word ("work", "friends", "home", "엄마",
    // "learn") with nothing particular around it. Only the reviewer sees that.
    expect(slips).toEqual(horoscopeReadings.filter(f => f.deterministic === 'slips').map(f => f.id));
    expect(caught.length + slips.length).toBe(20);
  });

  it('stays silent when the saves share no script with the reading', () => {
    expect(reusesConcreteSourceWord('작은 사용성 실험에서 망설이는 순간에 주목하고 있어요.',
      ['I watched someone struggle to find the save button.'])).toBe(true);
    expect(reusesConcreteSourceWord('Figma 파일을 열 때마다 망설여요.', ['Figma file for the clinic app.'])).toBe(true);
  });

  it('passes every horoscope through the older checks, so only the pre-check catches them', () => {
    for (const fixture of horoscopeReadings) {
      const { context, citedSignalIds } = contextFor(fixture);
      expect(readingQualityIssue({ body: fixture.reading, citedSignalIds }, context)).toBeNull();
    }
  });

  it('reads belief and prompt too, and only the saves the entry cites', () => {
    const fixture = horoscopeReadings.find(f => f.id === 'h-balance')!;
    const { context, citedSignalIds } = contextFor(fixture);
    expect(readingSpecificityIssue({ body: fixture.reading, prompt: 'What would lunch look like if you kept it?', citedSignalIds }, context)).toBeNull();
    expect(readingSpecificityIssue({ body: 'You keep booking meetings through lunch.', citedSignalIds: [citedSignalIds[0]!] }, context)).toBe('generic');
  });
});

describe('the slips go to the reviewer', () => {
  const slips = horoscopeReadings.filter(f => f.deterministic === 'slips');

  /* A scripted reviewer, not a semantic one: it answers `specific: false`
     for these entries the way the model is asked to. What this proves is the
     route: the slips reach the review with their saves and the `specific`
     criterion, and that verdict alone keeps them off the stack. */
  it.each(slips.map(f => [f.id, f] as const))('rejects %s when the reviewer finds it generic', async (_, fixture) => {
    const { context, citedSignalIds } = contextFor(fixture);
    let sent: TopOfMindReviewInput | undefined;
    const reasons: string[][] = [];
    const approved = await reviewReadingEntries([{ type: 'pattern', body: fixture.reading, citedSignalIds }], context, {
      reviewTopOfMind: async input => {
        sent = input;
        return { entries: input.entries.map((entry, index) => ({ index, languageMatches: true, grounded: true,
          synthesized: true, specific: false, supportingInspirationIds: entry.inspirationIds })) };
      },
    }, (_, why) => reasons.push(why));
    expect(approved.size).toBe(0);
    expect(reasons).toEqual([['generic']]);
    expect(sent!.inspirations.map(i => i.text).sort()).toEqual([...fixture.saves].sort());
    const request = buildTopOfMindReviewRequest(sent!);
    expect(request.systemInstruction!.parts[0]!.text).toContain('specific: would a stranger reading this entry recognise THIS person');
    expect(request.contents[0]!.parts[0]!.text).toContain(fixture.reading);
  });
});

describe('the concrete-word pre-check, at its edges', () => {
  it('calls a reading generic when its saves hold no concrete word at all', () => {
    expect(reusesConcreteSourceWord('You keep the Whitehall plans close.', [])).toBe(false);
    expect(reusesConcreteSourceWord('You keep the Whitehall plans close.', ['the and of', '...'])).toBe(false);
  });

  it('does not treat a text with no letters as Korean, or exempt it', () => {
    expect(reusesConcreteSourceWord('...', ['엄마 가게 냉장고가 또 고장났대.'])).toBe(false);
    expect(reusesConcreteSourceWord('2026', ['엄마 가게 냉장고가 또 고장났대.'])).toBe(false);
  });

  it('exempts only a reading whose script really differs from its saves', () => {
    expect(reusesConcreteSourceWord('엄마의 가게와 협탁이 같은 이야기예요.', ['Ordered the Whitehall plans.'])).toBe(true);
    expect(reusesConcreteSourceWord('You value growth.', ['Ordered the Whitehall plans.', '엄마 가게'])).toBe(false);
  });

  it('reads a common verb form as no word at all, so a Korean horoscope is generic', () => {
    expect(hangulVerbForm('있었어요')).toBe(true);
    expect(hangulVerbForm('하윤이')).toBe(false);
    expect(reusesConcreteSourceWord('당신은 늘 무언가를 찾고 있었어요', ['어제도 거기 있었어요. 하고 싶은 게 많았다.'])).toBe(false);
    expect(reusesConcreteSourceWord('영도대교를 건너면 숨이 막혀요', ['영도는 다리 건너는 순간부터 숨이 막혀.'])).toBe(true);
  });

  it('matches a Latin stem only across an inflection, not a shared prefix', () => {
    expect(sameStem('hospital', 'hospitals')).toBe(true);
    expect(sameStem('refasten', 'refastening')).toBe(true);
    expect(sameStem('steady', 'steadiest')).toBe(true);
    expect(sameStem('understand', 'underwater')).toBe(false);
    expect(sameStem('interesting', 'internet')).toBe(false);
    expect(sameStem('present', 'presentation')).toBe(false);
  });
});
