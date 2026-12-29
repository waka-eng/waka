/**
 * HOW A CHAT WITH PEOPLE IS WRITTEN DOWN, by every app this knows: KakaoTalk's
 * export on both phones and a computer, in Korean and English, its table, and
 * the logs of others. One place for it (2026-12-29): the import reads chats by
 * these (`many-notes`), and nothing that holds one gives a line for others to see
 * (`holdsChat`, asked by the server's `fit-to-show` and `report-lines`). The film's
 * own rule did not know the phone's line, and offered somebody else's words.
 *
 * Nothing is imported here, so both sides can read it.
 */

/* ═══ DATES AND TIMES, AS EXPORTS WRITE THEM ═══ */
const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
const WEEKDAY = '(?:[월화수목금토일]요일|\\([월화수목금토일]\\)|(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun)(?:day|nesday|rsday|urday)?)';
export const DAY = `(?:${WEEKDAY},?\\s*)?(?:\\d{4}\\s*[.\\-/년]\\s*\\d{1,2}\\s*[.\\-/월]\\s*\\d{1,2}\\s*(?:일|\\.)?|${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?,?\\s+\\d{4}|\\d{1,2}\\s+${MONTH},?\\s+\\d{4}|\\d{1,2}[./]\\d{1,2}[./]\\d{2,4})(?:\\s*,?\\s*${WEEKDAY})?`;
const TIME = '(?:(?:오전|오후|am|pm)\\s*)?\\d{1,2}:\\d{2}(?::\\d{2})?(?:\\s*[ap]\\.?m\\.?)?';
const STAMP = `${DAY}(?:,|\\s+at)?\\s+${TIME}`;

/** A phone's line: "2024년 3월 1일 오후 3:05, 이름 : 말". */
export const ON_PHONE = new RegExp(`^(${STAMP}),\\s(.{1,60}?)\\s:(?:\\s(.*))?$`, 'iu');
/** A phone's line that is nobody's: "…, 이름님이 들어왔습니다." */
export const ON_PHONE_SYSTEM = new RegExp(`^${STAMP},\\s\\S.*$`, 'iu');
/** A computer's line: "[이름] [오후 3:05] 말". */
export const ON_COMPUTER = new RegExp(`^\\[(.{1,60}?)\\]\\s\\[(${TIME})\\](?:\\s(.*))?$`, 'iu');
/** A day on a line of its own, bare or between dashes. */
export const DAY_LINE = new RegExp(`^(?:[-─—=]{3,}\\s*)?${DAY}(?:\\s*,?\\s*(?:at\\s+)?${TIME})?(?:\\s*[-─—=]{3,})?$`, 'iu');
/** Any other app's log of people talking: a day and a time, then a name ("3/1/26, 3:05 PM - Bom: ..."), or a time, a name and the words set apart by tabs. */
export const ANY_LOG = new RegExp(`^(?:\\[?${STAMP}\\]?\\s*-?\\s*([^:]{1,40}):\\s|${TIME}\\t([^\\t]{1,40})\\t)`, 'iu');
/** A chat saved as a table. */
export const CHAT_TABLE = /^"?(?:date|날짜)"?,"?(?:user|사용자|이름)"?,"?(?:message|메시지|내용)"?/iu;

/** Somebody came, went or was asked in: more than one person is here. */
export const SOMEBODY = /님(?:이|께서) (?:들어왔|들어오셨|나갔|나가셨)습니다\.?$|님을 (?:초대|내보)[가-힣]*습니다\.?$|\b(?:joined|left) (?:this|the) (?:chat|chatroom|group chat)\b|\binvited\b.+\bto\b/iu;

export const plain = (text: string) => text.replace(/\r\n?/gu, '\n').replace(/^\uFEFF/u, '').replace(/[\u00a0\u202f\u2007\u3000]/gu, ' ').replace(/[\u200b\u200e\u200f\u2066-\u2069]/gu, '');

/* ═══ SOMEBODY'S NAME, AND THEN WHAT THEY SAID ═══
   A line saved out of a chat by hand has only that: "하린: 불 꺼진 가게가 좋아". Nobody can tell a name
   from every other word, so a word before the mark is somebody unless all of it is
   known to be a heading. A line of theirs lost to that costs little; a friend's
   words given to them as their own cost a lot (a reviewer's lines, 2026-12-29). */
const HEADINGS = new Set((`오늘 오늘의 내일 내일의 어제 어제의 이번 이번주 이번달 올해 올해의 하루 하루의 지금 요즘 나중에 매일 주말 평일 아침 점심 저녁 밤 새벽 낮 봄 여름 가을 겨울 주 달 해 첫 마지막 처음 다음 새 새로운 내 나의 우리의 작은 좋은 좋았던 싫은 싫었던 궁금한 재밌는 재미있는 웃긴 이상한 중요한 필요한 기억할 기억하고 하고 싶은 할 한 해야 볼 갈 읽을 살 쓸 만들 먹을 들을 배울 가고 보고 읽고 본 들은 읽은 먹은 산 간
교훈 발견 생각 느낌 감상 후기 일 일들 것 것들 점 곳 때 말 메모 제목 부제 주제 장소 위치 주소 시간 날짜 일시 준비물 재료 목표 계획 규칙 순서 방법 질문 답 정답 대답 이유 원인 문제 결론 결과 요약 예 예시 참고 주의 추천 가격 영화 책 노래 음악 가사 드라마 전시 식당 카페 배경 소원 꿈 아이디어 버킷리스트 위시리스트 링크 출처 기록 일기 레시피 습관 관찰 실험 조건 상태 날씨 기분 단계 목록 리스트 한줄 줄 한마디 단어 문장 색 색깔 냄새 소리 맛 풍경 산책 여행 바다 하늘 비 눈 노을 커피 막차 첫차 버스 기차 옥상 골목 도서관 동네 학교 회사 집 방 부엌 창문 의자 운동 요리 공부 과제 회의 수업 월요일 화요일 수요일 목요일 금요일 토요일 일요일
today today's tomorrow yesterday tonight this week month year day days morning lunch dinner breakfast evening night weekend monday tuesday wednesday thursday friday saturday sunday winter spring summer autumn fall
the a an my our of for in on at to do be new old small good best worst first last next one two things thing favorite favourite
lesson lessons note notes memo todo idea ideas title subtitle topic theme place places time date when where what why how question questions answer reason reasons problem conclusion result summary example examples tip tips rule rules goal goals plan plans book books movie movies film song songs music lyrics recipe step steps reminder remember ps p.s thought thoughts feeling mood weather word words line list link source price color colour smell sound taste view walk trip sea sky rain snow coffee dream wish bucket diary journal observation habit`).split(/\s+/u));
/** All of it is a heading, or it has a numeral in it, or is too long to be what somebody is called. */
const isHeading = (words: string): boolean => {
  const each = words.toLowerCase().replace(/’/gu, "'").replace(/[()"“”‘#*]/gu, ' ').trim().split(/\s+/u);
  return each.length > 3 || each.every(word => HEADINGS.has(word) || HEADINGS.has(word.replace(/[은는]$/u, '')) || /\d/u.test(word) && !/[a-z_.]/u.test(word));
};
const SAID_BY = /^(?:[-•*·]\s*)?([^\s:：>][^:：>]{0,28}?)\s?(?:[:：](?!\/\/|\d\d)|[>›»](?=\s))\s*\S/u;
/** Set apart by a dash it is somebody only as one word, or as a name in two: "작은 서점 - 늦게까지 연다" is a place. */
const DASHED = /^(\p{L}[\p{L}\p{N}_.]{0,19}|\p{Lu}\p{L}+ \p{Lu}\p{L}+)\s[-–—]\s+\S/u;
/** "Harin  3:02 PM", and what they said on the next line. */
const NAME_AND_TIME = new RegExp(`^(\\D{1,28}?)\\s+${TIME}$`, 'iu');
const TIME_FIRST = new RegExp(`^\\[?${TIME}\\]?\\s+`, 'iu');
const NAME_ALONE = /^(?:[가-힣]{2,4}|\p{Lu}[\p{Ll}]+(?: \p{Lu}[\p{Ll}]+)?|@?(?=[a-z\d]*[._\d])[a-z\d][a-z\d._]{2,28})$/u;
/** One word on a line of its own that no name is: the end of a sentence, a kind of place. */
const NO_NAME = /(?:다|요|죠|까|을|를|에|에서)$|^[가-힣]{2,3}(?:장|관|점|방|역)$/u;
const somebodySays = (line: string): boolean => {
  const start = line.slice(0, 80).replace(TIME_FIRST, '');
  for (const by of [SAID_BY, DASHED, NAME_AND_TIME]) { const who = by.exec(start)?.[1]; if (who && !isHeading(who)) return true; }
  return false;
};
/** A name on its own line and words under it, as Instagram and Slack copy. */
const nameAbove = (lines: readonly string[]): boolean => lines.some((line, at) => Boolean(lines[at + 1]?.includes(' ')) && NAME_ALONE.test(line) && !NO_NAME.test(line) && !isHeading(line));

/* An AI's name or a "said" before the mark, and "[봄] [오후 3:02]". */
const AI_SPEAKS = /^(?:[^\n:：]{0,24}\bsaid|[^\n:：]{1,20}의 말|chatgpt|claude|gemini|copilot|perplexity|grok|assistant) ?[:：]/iu;
const IN_BRACKETS = /^\[[^\]]{1,24}\] ?\[[^\]]{1,16}\]/u;
/** Somebody is talking in it. One line is enough: it is a name and what they said. The person's own
    chat with oneself reads the same, and gives no line either. */
export function holdsChat(input: string): boolean {
  const lines = plain(input).trim().split('\n').map(line => line.trim());
  return nameAbove(lines) || lines.some(line => line !== '' && (AI_SPEAKS.test(line) || IN_BRACKETS.test(line) || somebodySays(line) || SOMEBODY.test(line) || CHAT_TABLE.test(line)
    || /\d:\d\d/u.test(line) && (ON_PHONE.test(line) || ON_COMPUTER.test(line) || ANY_LOG.test(line))));
}
