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

/* "Bom: …" twice, or one "ChatGPT said:": a chat was pasted, and no rule says which half is theirs. */
const SPEAKS = /^(?:\[[^\]\n]{1,24}\] ?\[[^\]\n]{1,16}\]|(?!https?:)[^\s:：]{1,20}(?: [^\s:：]{1,12})? ?[:：]\s*\S)/gmu;
const AI_SPEAKS = /^(?:[^\n:：]{0,24}\bsaid|[^\n:：]{1,20}의 말|chatgpt|claude|gemini|copilot|perplexity|grok|assistant) ?[:：]/imu;
/** Somebody is talking in it. One line of an export is enough: it is a name and what they said. The person's own
    chat with oneself reads the same, and gives no line either. */
export function holdsChat(input: string): boolean {
  const text = plain(input);
  if (AI_SPEAKS.test(text) || (text.match(SPEAKS)?.length ?? 0) > 1) return true;
  return text.split('\n').some(raw => { const line = raw.trim(); return SOMEBODY.test(line) || CHAT_TABLE.test(line) || /\d:\d\d/u.test(line) && (ON_PHONE.test(line) || ON_COMPUTER.test(line) || ANY_LOG.test(line)); });
}
