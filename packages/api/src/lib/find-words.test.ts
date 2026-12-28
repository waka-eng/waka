/** WHAT THIS MOCKS, AND WHY (gate G6): nothing. Pure functions on invented words. */
import { describe, expect, it } from 'vitest';
import { likeText, FIND_WORDS, findWords, whereFound } from './find-words.js';

describe('the words of a search', () => {
  it('each stands on its own, without the particle on its end', () => {
    expect(findWords('실이 삐뚤어진 책')).toEqual(['실이', '삐뚤어진', '책']);
    expect(findWords('가게를 언제')).toEqual(['가게', '언제']);
    expect(findWords('골목에서는 간판이')).toEqual(['골목', '간판']);
  });
  it('never cuts a word to one syllable, or touches another language', () => {
    expect(findWords('책이 아이 물을')).toEqual(['책이', '아이', '물을']);
    expect(findWords('crooked book')).toEqual(['crooked', 'book']);
  });
  it('drops marks about the sentence, keeps one that may be looked for, says each once and is bounded', () => {
    expect(findWords('“bench,” bench 50% #3')).toEqual(['bench', '50%', '#3']);
    expect(findWords('?!')).toEqual([]);
    expect(findWords(Array.from({ length: 40 }, (_, n) => `w${n}`).join(' '))).toHaveLength(FIND_WORDS);
  });
  it('escapes what a pattern would read as its own', () => expect(likeText('5%_!')).toBe('%5!%!_!!%'));
  it('shows the part of a recording that was found', () => {
    expect(whereFound('녹음해 둔 빗소리에 옆집 라디오가 같이 들어갔다', '빗소리')).toBe('녹음해 둔 빗소리에 옆집 라디오가 같이 들어갔다');
    const long = `${'앞에서 한참 다른 얘기를 하다가 '.repeat(6)}빗소리에 라디오가 섞였다`;
    expect(whereFound(long, '라디오 빗소리는')).toMatch(/^….*빗소리에 라디오가 섞였다$/);
    expect(whereFound(long, '없는 말')).toBeNull();
  });
});
