/** WHAT THIS MOCKS, AND WHY (gate G6): nothing. Pure words in, words out; no module is replaced. */
import { expect, it } from 'vitest';
import type { ConversationReplyInput, ConversationReplyResult } from './model-provider.js';
import { hardProblems, judgeConversationReply, replyRepairLines } from './conversation-reply-gates.js';
import { turnLines } from './conversation-turn.js';
import { buildConversationReplyRequest } from '../queue/gemini.js';

const at = (words: string, over: Partial<ConversationReplyInput> = {}): ConversationReplyInput => ({ preferredLocale: 'ko-KR', history: [{ role: 'user', content: '비가 와' }, { role: 'assistant', content: '네, 여기 있어요.' }, { role: 'user', content: words }], sources: [], onlyTheirs: 'plain', ...over });
const said = (answer: string): ConversationReplyResult => ({ kind: 'reply', answer, followUpQuestion: null, citations: [] });

it.each(['네, 여기 있어요.', '알겠어요.', '그런 날도 있죠. 저는 여기 있어요.', '언제든 말해요.', '안녕하세요. 와 줘서 좋아요.'])('a plain reply stands as it is, and no second one is asked for: %s', (answer) => {
  for (const words of ['응', '아니', '안녕']) expect(hardProblems(judgeConversationReply(said(answer), at(words)).problems)).toEqual([]);
});
it('and it is still held to its other rules', () => {
  expect(judgeConversationReply(said('꼭 나가야 해요.'), at('응')).problems).toContain('prescribes');
  expect(judgeConversationReply(said('“없는 말”이 떠올라요.'), at('응')).problems).toContain('quote');
  for (const line of replyRepairLines(['hands_back', 'prescribes', 'only_asks', 'said_before', 'echo', 'asks_again'], at('응'))) expect(line).not.toMatch(/next thought|could try|from their saves|thought of your own|connection/u);
});
it('the writer is told what to do, never why, and never to say that anything is held back', () => {
  for (const onlyTheirs of ['plain', 'asked'] as const) for (const words of ['응', '아니', '오늘 뭐 먹지?', '메모 보여줘']) {
    const lines = turnLines(at(words, { onlyTheirs }));
    expect(lines).toHaveLength(1); expect(lines[0]).toContain('Never say or hint that anything was left out'); expect(lines[0]).toContain('followUpQuestion null, nextAsks []');
    expect(lines[0]).not.toMatch(/danger|two days|the next thought is yours|One different thought/u);
    const all = JSON.stringify(buildConversationReplyRequest(at(words, { onlyTheirs, contextChanged: true })));
    expect(all).not.toContain('onlyTheirs'); expect(all).not.toContain('Little is saved'); expect(all).not.toContain('ask for the current view');
  }
  expect(turnLines(at('아니', {}))[0]).toContain('They said no');
});
it('goodbye, dying and being hurt keep their own lines', () => {
  for (const words of ['잘자', '나 진짜 죽고 싶어', '아빠한테 맞았어']) { const { onlyTheirs: _, ...any } = at(words); expect(turnLines(at(words))).toEqual(turnLines(any)); }
});
