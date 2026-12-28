/**
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. It is a pure function.
 */
import { expect, it } from 'vitest';
import { asksOrOffers, guessAsks } from '../src/lib/line-asks';

it.each([
  '서점을 하고 싶은데 걸리는 건 돈이고, 책 추천은 이미 통했어요.',
  '화분보다 물 주는 날이 문제일지도 몰라요.',
  '잘하는 일과 하고 싶은 일 사이에서 아직 고르는 중이에요.',
  '밤마다 오래된 영화 봐요.', '늘 거기에서 봐요.',
  '사람을 먼저 봐요.', '사람을 먼저 보세요.', 'Try as you might, the shop keeps coming back.',
  'Maybe the hours were never the problem.',
  'You keep asking "what if it fails?" about the shop.',
  'Which job to take turns on who you would sit beside.',
])('states: %s', line => { expect(asksOrOffers(line)).toBe(false); });

it.each([
  '가게 없이 추천부터 시작하면 어때요?', '가게 없이 추천부터 시작하면 어때요', '그 친구한테 먼저 물어볼까요?', '한 번 보여 주는 건 어떨까요.',
  '누가 오는지 묻기 전에 상부터 차려 봐요.', '하나만 골라 보세요.', '창문부터 닫지 말고 켜 봐요.', '그 편지를 꺼내 봐요.',
  '먼저 보여 줘 보세요.', '사진을 찍어 보세요.', '그 책을 먼저 읽어 보세요.', 'Try one evening without it.', 'You stayed until the cafe closed. What if the hours were never it?', 'How about telling her.', '빨리 식어도 되는 그릇이 있을까?',
])('asks or offers: %s', line => { expect(asksOrOffers(line)).toBe(true); });

it('a guess that ends in a check still says something; one that is a question asks', () => {
  for (const line of ['Two of these are about leaving. Am I close?', '혼자 정리할 시간이 필요한 것 같아요, 맞아요?', 'You fix things by hand.']) expect(guessAsks(line), line).toBe(false);
  for (const line of ['You keep leaving. Where would you stay?', '어디까지 가 보고 싶어요?', 'Am I close?']) expect(guessAsks(line), line).toBe(true);
});
