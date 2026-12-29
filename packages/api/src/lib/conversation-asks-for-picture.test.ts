/** "그려 줘", NOW THAT WAKA DRAWS NOTHING (2026-12-29).
 *
 * REPLACES the same cases of `talk-drawing.test.ts`, where the app drew it.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The reader of a message and the
 * lines the reply's writer is told are pure. */
import { expect, it } from 'vitest';
import { asksForPicture, turnLines } from './conversation-turn.js';
import type { ConversationReplyInput } from './model-provider.js';

it('knows when they ask to see the talk, and never takes a drawing of something else for that', () => {
  for (const text of ['그려 줘', '그려줘!', '이거 그림으로 보여줘', '지금 얘기 그려서 보여줘', '한눈에 정리해줘', '그림으로 봐요', 'draw it', 'can you draw this out?', 'show me a picture of this', 'visualize it please']) expect(asksForPicture(text), text).toBe(true);
  for (const text of ['강아지 그려 줘', '그림 그리고 싶어', '친구가 그림 그려 줬어', '보여 줘', 'draw a dog', 'show me', 'I like to draw it all day at work', '한눈에 반했어', '그림 배우고 있어']) expect(asksForPicture(text), text).toBe(false);
});

it('has the writer say plainly that there is none, say it in words, and never promise one', () => {
  const input = { preferredLocale: 'ko-KR', history: [{ role: 'user', content: '답장을 늘 늦게 해' }, { role: 'assistant', content: '미룰수록 더 잘 써야 할 것 같아져요.' }, { role: 'user', content: '그려 줘' }], sources: [], contextChanged: false } as unknown as ConversationReplyInput;
  const told = turnLines(input).join(' ');
  expect(told).toMatch(/You cannot draw: say so/u); expect(told).toMatch(/Never promise or describe a picture/u);
  expect(told, 'it still says the app draws it').not.toMatch(/draws it/u);
  expect(turnLines({ ...input, history: [...input.history.slice(0, 2), { role: 'user', content: '강아지 그려 줘' }] } as ConversationReplyInput).join(' ')).not.toMatch(/picture/u);
});
