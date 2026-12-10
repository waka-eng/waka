/**
 * A chat copied or shared out of an AI app (goal: principles-as-context,
 * Phase 5: save where you already are).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. A pure function over text,
 * and `sharedText` that calls it, as the share page does.
 */
import { describe, expect, it } from 'vitest';

import { sharedText } from '../src/components/ShareArrival';
import { aiChatText } from '../src/lib/ai-chat-share';

describe('an AI chat, saved as what it is', () => {
  it('keeps the person\'s lines as words and quotes the AI\'s, dropping only the labels', () => {
    expect(aiChatText('You said:\nWhat should I build first?\nClaude said:\nStart with the hull.\nOne plank at a time.'))
      .toBe('What should I build first?\n\n> Start with the hull.\n> One plank at a time.');
  });

  it('reads the Korean labels and a label with its words on the same line', () => {
    expect(aiChatText('나의 말:\n퇴사해도 될까?\nChatGPT의 말:\n먼저 끝이 보이는 일을 찾아보세요.')).toBe('퇴사해도 될까?\n\n> 먼저 끝이 보이는 일을 찾아보세요.');
    expect(aiChatText('Me: is it too late?\nGemini: No.')).toBe('is it too late?\n\n> No.');
  });

  it('leaves anything that names no AI speaker exactly as it came', () => {
    expect(aiChatText('You: the one who stayed.\nA line from the book.')).toBeNull();
    expect(aiChatText('A note to self')).toBeNull();
  });

  it('turns a shared chat into quotes on its way to the notepad', () => {
    expect(sharedText({ title: '', text: 'You said:\nhi\nChatGPT said:\nhello', url: '' }).text).toBe('hi\n\n> hello');
    expect(sharedText({ title: 'Page', text: 'plain words', url: 'https://example.com' }).text).toBe('plain words\nhttps://example.com');
  });
});
