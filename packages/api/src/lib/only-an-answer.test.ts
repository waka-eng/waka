/** WHAT THIS MOCKS, AND WHY (gate G6): nothing. Words in, a yes or a no out. Every line is invented. */
import { expect, it } from 'vitest';
import { onlyAnAnswer } from './only-an-answer.js';

it.each(['ㅇㅇ', '응', '몰라', '몰라요', '그냥', '그냥 잘래', '걍 잘래', '잘래', '그런가', '아니', '고마워', 'idk', 'yeah', 'ok', 'just going to sleep', 'good night', 'ㅋㅋㅋ'])('%s is said and done with', words => expect(onlyAnAnswer(words)).toBe(true));
it.each(['과제 망함', '나 좀 겁쟁이인 듯', '그냥 다 귀찮아서 도망가고 싶었어', '이름 물어봐야지', '버스 종점 가 보고 싶다', 'I quit band', 'ask his name first', '아니 근데 진짜 표를 다 고쳐 놨더라', '', '왜 나는 조용한 사람이 좋지?'])('"%s" has something in it, or is nothing at all', words => expect(onlyAnAnswer(words)).toBe(false));
