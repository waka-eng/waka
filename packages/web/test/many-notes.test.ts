/** MANY NOTES IN ONE PASTE OR ONE FILE (2026-12-29, `lib/many-notes.ts`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing; the reader is pure. Every chat,
 * note, poem and name here is made up. The shapes of the exports are written
 * from what is publicly known of them, not from a real person's file. */
import { describe, expect, it } from 'vitest';

import { MANY_NOTES_LIMIT, pairLast, readBrought } from '../src/lib/many-notes';

const texts = (input: string, me?: string) => { const found = readBrought(input, me); return found.kind === 'many' ? found.notes.map(note => note.text) : found.kind; };

const PHONE_KO = `나와의 채팅 님과 카카오톡 대화
저장한 날짜 : 2026년 12월 20일 오후 2:11


2026년 3월 1일 오후 3:05
2026년 3월 1일 오후 3:05, 한봄 : 국은 눈을 감고 간을 봐야 맛을 안다
2026년 3월 1일 오후 9:40, 한봄 : 사진
2026년 3월 2일 오전 1:12, 한봄 : 버스에서 들은 말
"거의 다 왔다는 말이 제일 멀다"

두 번 곱씹음
2026년 4월 9일 오전 11:00
2026년 4월 9일 오전 11:00, 한봄 : https://example.com/film
2026년 4월 9일 오전 11:00, 한봄 : 뺀 장면 얘기가 좋았다
2026년 4월 9일 오후 11:02, 한봄 : ㅋㅋㅋ
2026년 5월 3일 오후 1:00, 한봄 : 와이파이 비번 dodo1234
2026년 5월 3일 오후 1:30, 한봄 : 메시지가 삭제되었습니다.`;

describe('a chat with oneself', () => {
  it('from a phone, in Korean: each message, over as many lines as it had, and nothing the app wrote', () => {
    expect(readBrought(PHONE_KO)).toEqual({ kind: 'many', chat: true, sure: true, notes: [
      { text: '국은 눈을 감고 간을 봐야 맛을 안다' },
      { text: '버스에서 들은 말\n"거의 다 왔다는 말이 제일 멀다"\n\n두 번 곱씹음' },
      { text: 'https://example.com/film\n뺀 장면 얘기가 좋았다' },
      { text: '와이파이 비번 dodo1234', aside: true },
    ] });
  });

  it('from an iPhone, with its other way of writing a day', () => {
    expect(texts(`한봄 님과 카카오톡 대화\n저장한 날짜 : 2026. 12. 20. 오후 2:11\n\n2026년 3월 1일 일요일\n2026. 3. 1. 오후 3:05, 한봄 : 창가 자리에서만 생각이 난다\n2026. 3. 1. 오후 5:05, 한봄 : 벚나무는 우체국 앞이 제일 늦다`, '한봄'))
      .toEqual(['창가 자리에서만 생각이 난다', '벚나무는 우체국 앞이 제일 늦다']);
  });

  it('from a computer, where the day stands on a line of its own', () => {
    expect(texts(`나와의 채팅 님과 카카오톡 대화\r\n저장한 날짜 : 2026-12-20 14:11:22\r\n\r\n--------------- 2026년 3월 1일 일요일 ---------------\r\n[한봄] [오후 3:05] 창가 자리에서만 생각이 난다\r\n[한봄] [오후 3:09] 이모티콘\r\n--------------- 2026년 3월 2일 월요일 ---------------\r\n[한봄] [오후 3:05] 다음 날 같은 시각의 다른 생각\r\n둘째 줄`))
      .toEqual(['창가 자리에서만 생각이 난다', '다음 날 같은 시각의 다른 생각\n둘째 줄']);
  });

  it('in English, from a phone and from a computer', () => {
    expect(texts(`KakaoTalk Chats with Me\nDate Saved : Dec 20, 2026 2:11 PM\n\nMarch 1, 2026 3:05 PM\nMarch 1, 2026, 3:05 PM, Bom : The soup tastes clearer with my eyes closed\nMarch 1, 2026, 4:05 PM, Bom : Photo\nMar 2, 2026 at 09:10, Bom : A bus window is where I think`, 'bom'))
      .toEqual(['The soup tastes clearer with my eyes closed', 'A bus window is where I think']);
    expect(texts(`--------------- Sunday, March 1, 2026 ---------------\n[Bom] [3:05 PM] The soup tastes clearer with my eyes closed\n[Bom] [3:50 PM] Emoticons\n[Bom] [4:05 PM] A bus window is where I think`, 'Bom'))
      .toEqual(['The soup tastes clearer with my eyes closed', 'A bus window is where I think']);
  });

  it('as the table a Mac saves', () => {
    expect(texts(`Date,User,Message\n2026-03-01 15:05:11,"한봄","국은 눈을 감고, 간을 본다"\n2026-03-01 15:05:40,"한봄","두 줄로\n""이렇게"" 썼다"\n2026-03-02 09:00:00,"한봄","사진"`, '한봄'))
      .toEqual(['국은 눈을 감고, 간을 본다\n두 줄로\n"이렇게" 썼다']);
  });

  it('messages copied out of the window, with no head over them', () => {
    expect(texts('[한봄] [오후 3:05] 창가 자리에서만 생각이 난다\n[한봄] [오후 4:05] 벚나무는 우체국 앞이 제일 늦다', '한봄')).toHaveLength(2);
  });

  it('keeps the newest of a very long one, and says it is not all', () => {
    const long = readBrought(`나와의 채팅 님과 카카오톡 대화\n\n${Array.from({ length: 200 }, (_, n) => `2026년 3월 ${1 + n % 28}일 오후 ${1 + n % 11}:${10 + n % 50}, 한봄 : ${n}번째로 적어 둔 생각`).join('\n')}`);
    expect(long).toMatchObject({ kind: 'many', notAll: true });
    if (long.kind !== 'many') throw new Error();
    expect(long.notes).toHaveLength(MANY_NOTES_LIMIT);
    expect(long.notes.at(-1)!.text).toBe('199번째로 적어 둔 생각');
  });

  it('what looks private is put aside, whatever it is; a day and a link are not', () => {
    const aside = (words: string) => { const found = readBrought(`나와의 채팅\n2026년 3월 1일 오후 3:05, 한봄 : ${words}\n2026년 3월 1일 오후 4:05, 한봄 : 다른 메모 하나`); return found.kind === 'many' ? Boolean(found.notes[0]!.aside) : found.kind; };
    for (const words of ['110-222-333444 하나은행', '010-0000-0000 정비소', 'pw: happy99', '인증번호 [123456]', 'someone@example.test 로 보내기', '엄마가 한 말\n[엄마] [오후 3:05] 밥은 먹었니']) expect(aside(words), words).toBe(true);
    for (const words of ['2026년 3월 1일에 처음 간 가게', 'https://example.com/p/12345678901 이 글 좋다', '7시 30분 기차 창가 자리']) expect(aside(words), words).toBe(false);
  });
});

describe("other people's words", () => {
  const TWO = `도윤 님과 카카오톡 대화\n저장한 날짜 : 2026년 12월 20일 오후 2:11\n\n2026년 3월 1일 오후 3:05, 한봄 : 오늘 국이 유난히 맑더라\n2026년 3월 1일 오후 3:06, 도윤 : 나는 요즘 잠이 안 와\n2026년 3월 1일 오후 3:07, 한봄 : 산책할래`;
  it('a chat with somebody gives nothing: not their words, not their name, and no guess at who is who', () => {
    for (const me of [undefined, '한봄', '도윤']) expect(readBrought(TWO, me)).toEqual({ kind: 'others' });
    expect(readBrought('[한봄] [오후 3:05] 국이 맑더라\n[도윤] [오후 3:06] 잠이 안 와', '한봄')).toEqual({ kind: 'others' });
    expect(readBrought('Date,User,Message\n2026-03-01 15:05:11,"한봄","국이 맑더라"\n2026-03-01 15:06:11,"도윤","잠이 안 와"', '한봄')).toEqual({ kind: 'others' });
    expect(JSON.stringify(readBrought(TWO))).not.toMatch(/도윤|잠이/u);
  });

  it('nor a chat copied from the middle, or saved by another app', () => {
    for (const chat of [
      '밥은 먹었니\n[엄마] [오후 3:05] 우산 챙겨라\n[한봄] [오후 3:06] 응\n[엄마] [오후 3:07] 전화해',
      '3/1/26, 3:05 PM, Bom : the soup was clear\n3/1/26, 3:06 PM, Doyun : I cannot sleep\n3/1/26, 3:07 PM, Bom : walk?',
      '3/1/26, 3:05 PM - Bom: the soup was clear\n3/1/26, 3:06 PM - Doyun: I cannot sleep\n3/1/26, 3:07 PM - Bom: walk?',
      '[1/3/2026, 15:05:11] Bom: the soup was clear\n[1/3/2026, 15:06:11] Doyun: I cannot sleep\n[1/3/2026, 15:07:11] Bom: walk?',
      '2026.03.01 일요일\n15:05\t한봄\t국이 맑더라\n15:06\t도윤\t잠이 안 와\n15:07\t한봄\t산책할래',
    ]) expect(readBrought(chat, '한봄'), chat).toEqual({ kind: 'others' });
    expect(readBrought('09:00 수학: 창가 자리\n10:30 국어: 발표 준비\n13:00 체육: 운동화'), 'a timetable').toEqual({ kind: 'one' });
  });

  it('one name is not proof: it is only sure when the chat says so, or the name is theirs', () => {
    const one = (head: string, who: string, me?: string) => { const found = readBrought(`${head} 님과 카카오톡 대화\n\n2026년 3월 1일 오후 3:05, ${who} : 밥은 먹었니\n2026년 3월 2일 오후 3:05, ${who} : 우산 챙겨라`, me); return found.kind === 'many' ? found.sure : found.kind; };
    expect(one('엄마', '엄마', '한봄'), 'a mother nobody answered').toBe(false);
    expect(one('한봄', '한봄', '한봄')).toBe(true);
    expect(one('나와의 채팅', '봄이')).toBe(true);
    expect(one('봄이', '회원님')).toBe(true);
  });

  it('somebody came in: more than one was there, whoever wrote', () => {
    expect(readBrought(`한봄 님과 카카오톡 대화\n\n2026년 3월 1일 오후 3:00, 도윤님이 들어왔습니다.\n2026년 3월 1일 오후 3:05, 한봄 : 여기 메모해 둘게\n2026년 3월 2일 오후 3:05, 한봄 : 내일 창가 자리로`, '한봄')).toMatchObject({ sure: false });
  });

  it('their own note that quotes a line of a chat is their note', () => {
    expect(readBrought('엄마가 보낸 말이 계속 생각난다.\n[엄마] [오후 3:05] 밥은 먹었니\n[엄마] [오후 3:06] 우산 챙겨라\n이런 게 사랑인가 싶다.')).toEqual({ kind: 'one' });
  });
});

describe('notes one after another', () => {
  const NOTES = `면접에서 느낀 것\n목소리가 떨려도 천천히 말하면 다들 끝까지 들어 준다는 걸 알았다\n\n할머니 국\n국은 눈을 감고 간을 봐야 맛을 안다고 하셨다. 나도 해 보니 그랬다\n\n읽을 것\n- 오래된 부엌 이야기\n- 등대지기의 겨울`;
  it('a run of them, each with its name over it', () => {
    expect(texts(NOTES)).toEqual(NOTES.split('\n\n'));
  });
  it('a line drawn between them, a day over each, or clearly put apart', () => {
    expect(texts('우산은 빌려줄 때 제일 우산 같다\n---\nhttps://example.com/film\n---\n발표: 첫 문장만 외우기')).toHaveLength(3);
    expect(texts('2026년 3월 1일 일요일\n국이 맑아서 좋았다\n\n2026년 3월 4일\n창가 자리는 늘 비어 있다\n\n조금 더 앉아 있었다')).toEqual(['2026년 3월 1일 일요일\n국이 맑아서 좋았다', '2026년 3월 4일\n창가 자리는 늘 비어 있다\n\n조금 더 앉아 있었다']);
    expect(texts('우산은 빌려줄 때 제일 우산 같다\n\n\n\nhttps://example.com/film\n\n\n\n읽을 것\n- 오래된 부엌 이야기\n- 등대지기의 겨울')).toHaveLength(3);
  });
  it('a list of thoughts; never a list of things', () => {
    expect(texts('- 우산은 빌려줄 때 제일 우산 같다는 생각\n- 발표는 첫 문장만 외우면 나머지는 따라온다\n- 창가 자리는 비어 있어도 누가 있는 것 같다')).toEqual(['우산은 빌려줄 때 제일 우산 같다는 생각', '발표는 첫 문장만 외우면 나머지는 따라온다', '창가 자리는 비어 있어도 누가 있는 것 같다']);
    expect(texts('- 우유\n- 계란\n- 파 한 단\n- 두부 두 모')).toBe('one');
    expect(texts('여행에 가져갈 것\n- 우산은 접히는 걸로 하나 챙기기\n- 책은 얇은 것으로 두 권만 넣기\n- 창가에서 읽을 편지 봉투째로')).toBe('one');
    expect(texts('- [ ] 도서관에 책 두 권 반납하고 오기\n- [ ] 수선집에 맡긴 코트 찾아오기\n- [x] 할머니께 전화해서 안부 여쭙기')).toBe('one');
    expect(texts('1. 물을 먼저 끓이고 소금을 넣는다\n2. 면을 넣고 시간을 재지 않는다\n3. 하나 건져서 먹어 보고 불을 끈다')).toBe('one');
  });
});

describe('one text stays whole', () => {
  const WHOLE: Record<string, string> = {
    'a poem': '우체국 앞\n\n벚나무는 늦게 핀다\n늦은 편지처럼\n\n나는 창가에 앉아\n아직 오지 않은 것을\n읽는다\n\n봄은 뒷면부터\n젖는다',
    'a poem with wide spaces': '벚나무는 늦게 핀다\n\n\n늦은 편지처럼\n\n\n나는 창가에 앉아\n\n\n아직 오지 않은 것을 읽는다',
    'a poem with a line drawn in it': '벚나무는 늦게 핀다\n늦은 편지처럼\n---\n나는 창가에 앉아\n아직 오지 않은 것을 읽는다\n---\n봄은 뒷면부터\n젖는다',
    'an English poem': 'The kettle hums before the light,\nthe street has not begun.\n\nI keep a window for the night\nand lend it to the sun.\n\nThe letters that I did not write\nare opened, one by one.',
    'a lyric with its refrain': '불을 끄면 들려\n네가 조율하던 소리\n\n천천히 와도 돼\n나는 여기 있을게\n\n비가 그친 골목\n젖은 신발 두 켤레\n\n천천히 와도 돼\n나는 여기 있을게',
    'an essay': '나는 늘 조용한 부엌을 좋아했다. 아무도 말하지 않는 시간에 냄비가 끓는 소리는 누군가 곁에 있는 것 같았고, 그 소리를 들으려고 일부러 늦게 잠들던 때도 있었다.\n\n그런데 이사를 오고 나서는 그 소리가 들리지 않았다. 벽이 두꺼워서인지, 내가 바빠져서인지는 모르겠다.\n\n결국 나는 냄비를 새로 샀다. 뚜껑이 잘 맞지 않는 것으로.',
    'an essay broken with stars': '문을 닫고 나왔다. 골목은 젖어 있었다.\n\n* * *\n\n다음 날에도 비가 왔다. 우산은 그대로 있었다.\n\n* * *\n\n아무도 묻지 않았다. 나도 말하지 않았다.',
    'short paragraphs, as a post is written': '요즘은 천천히 걷는다.\n\n신호가 바뀌어도 뛰지 않는다.\n\n늦으면 늦는 대로 도착한다.\n\n이상하게 약속에는 덜 늦는다.',
    'a letter': '도윤에게\n\n잘 지내지? 여기는 눈이 왔어.\n\n네가 준 장갑을 끼고 다녀.\n\n봄에 보자.\n\n한봄 드림',
    'a report': '서론\n이 글은 골목의 간판이 어떻게 바뀌어 왔는지 살펴본다. 특히 글씨에 주목한다.\n\n본론\n오래된 간판은 손으로 쓴 글씨가 많았고, 가게마다 모양이 달랐다.\n\n결론\n글씨가 사라지면 골목의 목소리도 함께 사라진다.',
    'a recipe': '토마토 국수\n\n재료\n토마토 세 개, 국수 두 줌, 소금 조금\n\n만드는 법\n토마토를 먼저 볶다가 물을 붓고 끓인다. 국수는 따로 삶아 둔다.',
    'a recipe with no name over it': '재료\n토마토 세 개, 국수 두 줌, 소금 조금\n\n만드는 법\n토마토를 먼저 볶다가 물을 붓고 끓인다. 국수는 따로 삶아 둔다.\n\n먹는 법\n국수에 소금을 조금 더 넣고 식기 전에 먹는다. 남기면 불어서 맛이 없다.',
    'one short note': '우산은 빌려줄 때 제일 우산 같다는 생각을 했다.',
  };
  for (const [name, text] of Object.entries(WHOLE)) it(name, () => { expect(texts(text)).toBe('one'); });
  it('a chat with an AI, which has its own way in', () => {
    expect(texts('You said: 창가 자리가 왜 좋을까\nChatGPT said: 빛 때문일 수 있어요.\n\nYou said: 그래도 밤에도 좋던데\nChatGPT said: 그럼 다른 이유겠네요.')).toBe('one');
  });
});

describe('which of them goes last', () => {
  it('the two that share the rarest words, the others as they were', () => {
    expect(pairLast(['기타는 불을 끄고 조율하면 더 잘 들린다', '새로 산 양말', '국은 눈을 감고 간을 본다', '불을 끄면 할머니 국 냄새가 난다', '버스 창가 자리'])).toHaveLength(5);
    expect(pairLast(['조율이 끝난 기타를 오래 안고 있었다', '새로 산 양말', '버스 창가 자리', '기타를 배우면 손끝이 단단해진다', '벚나무'])).toEqual(['새로 산 양말', '버스 창가 자리', '벚나무', '조율이 끝난 기타를 오래 안고 있었다', '기타를 배우면 손끝이 단단해진다']);
  });
  it('one note kept twice is not two that meet', () => {
    expect(pairLast(['할머니 국은 눈을 감고 간을 본다', '할머니 국은 눈을 감고 간을 본다 정말', '기타를 배우면 손끝이 단단해진다', '조율이 끝난 기타를 오래 안고 있었다']).slice(-2)).toEqual(['기타를 배우면 손끝이 단단해진다', '조율이 끝난 기타를 오래 안고 있었다']);
  });
  it('the same word with another ending is the same word', () => {
    expect(pairLast(['기타는 불을 끄면 더 잘 들린다. 눈이 쉬어서 그런가 보다', '새로 산 양말', '국은 눈을 감고 간을 본다', '버스 창가 자리']).slice(-2)).toEqual(['기타는 불을 끄면 더 잘 들린다. 눈이 쉬어서 그런가 보다', '국은 눈을 감고 간을 본다']);
  });
  it('nothing is shared: a list or a link does not speak for the rest', () => { expect(pairLast(['새로 산 양말이 따뜻하다', 'https://example.com/film', '읽을 것\n- 등대지기의 겨울']).at(-1)).toBe('새로 산 양말이 따뜻하다'); });
  it('and nothing moves when nothing is shared', () => { expect(pairLast(['새로 산 양말', '버스 창가 자리'])).toEqual(['새로 산 양말', '버스 창가 자리']); });
});
