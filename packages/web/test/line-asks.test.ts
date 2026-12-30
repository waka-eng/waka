/**
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. It is a pure function.
 */
import { expect, it } from 'vitest';
import { lineKind, asksOrOffers, guessAsks, tellsToDo } from '../src/lib/line-asks';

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
  for (const line of ['Two of these are about leaving. Am I close?', '혼자 정리할 시간이 필요한 것 같아요, 맞아요?', 'You fix things by hand.',
    '종이 얘기를 적은 걸 보면, 만드는 것보다 보여 주는 쪽이 궁금한가 봐요. 맞나요?', 'From what you wrote, showing is what you are curious about. Am I close?']) { expect(guessAsks(line), line).toBe(false); expect(lineKind(line), line).toBe('says'); }
  for (const line of ['You keep leaving. Where would you stay?', '어디까지 가 보고 싶어요?', 'Am I close?']) expect(guessAsks(line), line).toBe(true);
});

/* On the days after they said that they do not want to live, no line may give them something to do (`still-days`, 2026-12-30). */
const TASKS = '오늘 저녁 8시에 알람 하나만 맞춰요.|내일 아침 그 친구에게 한 줄만 보내요.|오늘은 폰을 다른 방에 둬요.|먼저 책상부터 치워요.|하루에 10분만 걸어요.|그 편지를 오늘 써요.|안 쓰는 앱을 지워요.|그 사람에게 전화해야 해요.|한 가지만 골라요.|오늘은 일찍 자면 돼요.|지금 창문을 열어요.|'
  + '일요일 저녁을 비워 둬요.|내일은 거절해 봐요.|할 일을 적어 둬요.|잠깐 쉬어요.|오늘 하나만 하기.|이제 그만 미뤄요.|걱정하지 마세요.|Set one alarm for eight tonight.|Pick one evening and keep it free.|'
  + 'Tonight, leave your phone in the kitchen.|You should call her.|Write the first line.|It\'s time to rest.|Don\'t answer after nine.|You love evenings. Keep one free.|'
  + 'Go outside for ten minutes.|This week, say no once.|Text him back.|You need to stop answering at 2am.';
const PLAIN = '아무도 못 건드리는 저녁을 바라면서, 그런 저녁이 없던 사람들을 계속 담아 두네요.|요즘은 오래된 글씨 앞에 멈춰 서는 날이 많아요.|작은 실험을 통해 더 명확한 방향을 찾고 있어요.|손맛을 믿는 할머니와 금으로 메운 그릇에서 같은 마음을 봐요.|혼자 있는 시간이 필요한 것 같아요.|'
  + '늘 남의 저녁을 먼저 챙겨요.|하나만 오래 하는 사람을 부러워해요.|오늘보다 십 년 뒤를 자주 생각해요.|조용한 방에서만 말이 나와요.|말을 줄이는 사람을 믿어요.|잘하는 일과 하고 싶은 일 사이에서 아직 고르는 중이에요.|이제는 이기는 것보다 오래 하는 게 좋아졌어요.|'
  + '한 번도 끝까지 물어본 적이 없네요.|떠나는 사람보다 남는 사람에게 마음이 가요.|You ask for evenings nobody can touch.|You keep a door open and call it rest.|Maybe the hours were never the problem.|'
  + 'Rest is what you call the days nobody asks.|Evenings are where you go to be nobody.|You trust whoever gives up an evening.|Three of these are about leaving early.|'
  + 'What you keep is mostly unfinished.|Quiet rooms bring the words out of you.|You could never stand a loud room.|Half of what you save is by people who quit.|'
  + 'Small shops keep coming back.|Leaving was easier than asking.|Work shows up in everything you save.|Making things by hand calms you.';
it('hears a line that gives them something to do, however it is put', () => { expect(TASKS.split('|').filter(line => !tellsToDo(line) && !asksOrOffers(line))).toEqual([]); });
it('and not one that says what they do', () => { expect(PLAIN.split('|').filter(tellsToDo)).toEqual([]); });
