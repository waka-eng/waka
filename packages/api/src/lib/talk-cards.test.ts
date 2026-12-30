/**
 * FINDING A CARD'S WORDS, CHOOSING BETWEEN CARDS, AND BOTH TOGETHER ON TALKS
 * WHOSE GOOD LINES ARE KNOWN.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the model. Its answers are written by
 * hand in `test/fixtures/talk-cards.ts`, so this says what the code does with
 * an answer and nothing about how good a real one is. `pnpm eval:talk-cards
 * --live` is what asks a real model.
 */
import { describe, expect, it } from 'vitest';

import { scoreTalk, TALKS_FOR_CARDS } from '../../test/fixtures/talk-cards.js';
import {
  BroadcastExtractionError, buildBroadcastExtractionRequest, finalizeExtractedCards, normalizeSource, parseBroadcastExtractionResponse,
} from './broadcast-extraction.js';
import type { ExtractionPassage, RawExtractedBroadcastCard } from './model-provider.js';
import { sentencesAround, talkToSearch } from './talk-anchor.js';
import { cardsFor, chooseCards, leansOnSomethingElse, standing } from './talk-card-choice.js';

const talk = (...texts: string[]): ExtractionPassage[] => texts.map((text, index) => ({ at: index + 1, speaker: 'Kim', text }));
const raw = (over: Partial<RawExtractedBroadcastCard>): RawExtractedBroadcastCard =>
  ({ kind: 'text', body: 'A card.', secondaryText: null, attribution: null, url: null, at: 1, anchor: '', ...over });

describe('finding the words a card was made from', () => {
  const passages = talk(
    '저희가 그 오픈 에이아이 에이피아이를 처음 썼을 때 음 사람들이 다 말렸거든요 근데 저는 그냥 했어요.',
    'You know, I I think the thing is that we we never hired a sales person until, um, the founders had closed forty deals ourselves. It costs 3.5 dollars at smallsharp.tools today. Then we left.',
    'Well the thing is, the thing is that we never, we never hired a sales person at all.',
  );
  const find = talkToSearch(passages);

  it.each([
    ['the spacing put right', '오픈에이아이 에이피아이를 처음 썼을 때', 1],
    ['a pause left out', '처음 썼을 때 사람들이 다 말렸거든요', 1],
    ['"um" left out', 'never hired a sales person until the founders had closed forty deals', 2],
    ['a word said twice, once', 'You know I think the thing is that we never hired a sales person', 2],
    ['three words said twice, once', 'the thing is that we never hired a sales person', 3],
    ['a misheard letter put right', 'the founders had closed fourty deals ourselves', 2],
  ])('knows them with %s', (_, words, at) => {
    expect(find(words, at)?.passage.at).toBe(at);
  });

  it('does not take a different number, a lost "never", or other words for them', () => {
    expect(find('It costs 4.5 dollars at smallsharp.tools today', 2)).toBeNull();
    expect(find('the thing is that we hired a sales person until the founders', 2)).toBeNull();
    expect(find('the investors had opened fifty offices themselves', 2)).toBeNull();
    expect(find('we left', 2)).toBeNull();
  });

  it('gives back the talk\'s own sentence, whole, with a point or an address inside it', () => {
    expect(sentencesAround(find('costs 3.5 dollars at smallsharp', 2)!)).toBe('It costs 3.5 dollars at smallsharp.tools today.');
    expect(sentencesAround(find('never hired a sales person until the founders', 2)!)).toMatch(/^You know, I I think .* ourselves\.$/);
  });

  it('takes in the sentences beside it that the card also tells, and no others', () => {
    const [said] = talk('Good morning to all of you. We charged nineteen dollars because we were scared. At two hundred, a third of the customers left. I had soup for lunch.');
    const words = talkToSearch([said!])('we charged nineteen dollars because we were scared', 1)!;
    expect(sentencesAround(words, 'We were scared and charged nineteen dollars. At two hundred a third of our customers left.'))
      .toBe('We charged nineteen dollars because we were scared. At two hundred, a third of the customers left.');
    expect(sentencesAround(words, '무서워서 싸게 받았어요.')).toBe('We charged nineteen dollars because we were scared.');
  });

  it('searches the longest talk that is allowed for words that are not in it without holding anything up', () => {
    const long = Array.from({ length: 200 }, (_, i) => `${i} the founders had opened another shop on the corner and nobody came for ${i} weeks. `.repeat(7).slice(0, 600));
    const search = talkToSearch(talk(...long));
    const started = performance.now();
    for (let i = 0; i < 14; i++) expect(search(`the investors had closed another school near the river ${i} times`, i)).toBeNull();
    expect(performance.now() - started).toBeLessThan(2_000);
  });
});

describe('choosing which cards are shown', () => {
  const at = (passageAt: number, worth: number) => ({ passageAt, start: 0, standing: worth });

  it('asks for more than it shows, by how long the talk is', () => {
    expect(cardsFor(talk('x'.repeat(500)))).toEqual({ ask: 8, show: 5 });
    expect(cardsFor(talk(...Array.from({ length: 30 }, () => 'x'.repeat(600))))).toEqual({ ask: 14, show: 10 });
    expect(cardsFor(talk('가'.repeat(1_500))).show).toBe(6);
  });

  it('takes the strongest from all over the talk, in the order they were said, and keeps the rest', () => {
    const cards = [at(1, 4), at(1, 4), at(1, 4), at(20, 4), at(39, 5), at(40, 2)];
    const { chosen, spare } = chooseCards(cards, 3, 40);
    expect(chosen.map((card) => card.passageAt)).toEqual([1, 20, 39]);
    expect(spare).toHaveLength(3);
    expect(spare.at(-1)!.standing).toBe(2);
  });

  it('does not offer what anybody could say', () => {
    expect(chooseCards([at(1, 5), at(2, 4), at(3, 4), at(4, 2), at(5, 1)], 3, 5).spare.map((card) => card.standing)).toEqual([2]);
  });

  it('stops at three when the others are weak, and shows weak ones when there is nothing else', () => {
    expect(chooseCards([at(1, 5), at(2, 5), at(3, 4), at(4, 2)], 8, 4).chosen).toHaveLength(3);
    expect(chooseCards([at(1, 2), at(2, 1)], 8, 4).chosen).toHaveLength(2);
  });

  it('sets back a line that leans on another, and advice any talk could give', () => {
    for (const body of ['This is why we said no.', 'They never came back.', 'The speaker says small teams win.', '그래서 사람을 안 뽑았어요.', '강연자는 거절이 중요하다고 했어요.']) {
      expect([body, leansOnSomethingElse(body)]).toEqual([body, body !== 'They never came back.']);
    }
    for (const body of ['This week, build one thing.', 'Its price is a promise.', '그 주에는 안 해요.', '이번 주에 하나만 만들어요.']) expect([body, leansOnSomethingElse(body)]).toEqual([body, false]);
    expect(standing('Never give up.', 4)).toBeLessThan(standing('Read the list on the first of the month.', 3));
  });
});

describe('an answer that is not quite right', () => {
  const passages = talk('We kept a list of every idea that was good but not now, with dates. Maren told us to read it each month. "The third reading kills most of them," she said.');
  const finish = (...cards: RawExtractedBroadcastCard[]) => finalizeExtractedCards({ title: 'A list', intro: null, cards }, { passages, language: 'source', detected: 'text' });
  const anchor = 'a list of every idea that was good but not now';

  it('costs one card when one card is misshapen, and says so', () => {
    const answer = parseBroadcastExtractionResponse({ title: 'A list', intro: null, cards: [
      { body: 'Keep a list.', anchor, at: 0, strength: 9 }, { body: 'No words given' }, 'nonsense'] });
    expect(answer).toMatchObject({ misshapen: 2, cards: [{ at: 1, kind: 'text', url: null, strength: 5 }] });
    expect(finalizeExtractedCards(answer, { passages, language: 'source', detected: 'text' }).leftOut.unusable).toBe(2);
    expect(() => parseBroadcastExtractionResponse({ title: '', intro: null, cards: ['nonsense'] })).toThrow();
  });

  it('keeps the stronger of two cards with one idea', () => {
    const made = finish(raw({ body: 'Write good ideas down.', idea: 'the not now list', anchor, strength: 3 }), raw({ body: 'Give every idea a date and a later.', idea: 'The not now list', anchor, strength: 5 }));
    expect(made.items.map((item) => item.body)).toEqual(['Give every idea a date and a later.']);
    expect(made.leftOut.repeated).toBe(1);
  });

  it('takes the marks off words that are nearly the talk\'s, and refuses a quotation that is not', () => {
    expect(finish(raw({ body: 'She said "the third reading killed most of them" and it did.', anchor })).items[0]!.body).toBe('She said the third reading killed most of them and it did.');
    expect(() => finish(raw({ body: 'She said "raise as much money as you can" to us.', anchor }))).toThrow(BroadcastExtractionError);
  });

  it('marks a name the talk never said, and not one it did', () => {
    const look = (body: string) => finish(raw({ body, anchor })).checks[0]!.look;
    expect(look('Keep a list, as Steve told us.')).toEqual(['name']);
    expect(look("Keep a list, as Maren told us. I'm glad we did.")).toEqual([]);
  });
});

describe('on talks whose good lines are known', () => {
  const answered = TALKS_FOR_CARDS.filter((one) => one.answer.cards.length > 0);
  const made = (one: (typeof TALKS_FOR_CARDS)[number]) => {
    const source = normalizeSource(one.text);
    return finalizeExtractedCards(one.answer, { passages: source.passages, language: one.language, detected: source.detected });
  };

  it.each(answered.map((one) => [one.id, one] as const))('%s: every good line is shown and no trap is', (_, one) => {
    const score = scoreTalk(one, made(one));
    expect(score).toMatchObject({ missed: [], trapped: [], faults: [], leftOut: 0, thirds: 3 });
  });

  it('holds the words it is judged by', () => {
    for (const one of TALKS_FOR_CARDS) for (const { words } of [...one.ideas, ...one.traps]) expect([one.id, words, one.text.includes(words)]).toEqual([one.id, words, true]);
  });

  it('tells the writer how many, and where the talk ends', () => {
    const { passages } = normalizeSource(TALKS_FOR_CARDS[0]!.text);
    const said = buildBroadcastExtractionRequest({ passages, language: 'source' }).contents[0]!.parts[0]!.text;
    expect(said).toContain(`Write at most ${cardsFor(passages).ask} cards. The talk is ${passages.length} passages long`);
  });
});
