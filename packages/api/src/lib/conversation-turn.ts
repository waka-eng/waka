/**
 * ═══ WHERE THE TALK STANDS, READ BEFORE A REPLY IS WRITTEN (2026-12-28) ═════
 *
 * Founder: "정말 적극적으로 다가와야 돼. 좋은 생각을 할 수 있고 좋은 질문을 할 수 있도록";
 * "make humans smarter is my ultimate goal". A chat opened well and then died
 * by its third turn (`docs/craft/five-turn-talks.md`): a short "응" found none
 * of their saves, so WAKA had nothing to bring and asked; nothing said which
 * saves had been used, so it used the first one five times.
 *
 * This reads the words already in the chat and says what kind of turn it is,
 * what WAKA has said, and what is still unsaid. Pure: no model, no database,
 * no clock. The writer is told it (`turnLines`), the search uses it
 * (`conversation-material.ts`), and the gates hold it
 * (`conversation-reply-gates.ts`).
 */
import type { ConversationReplyInput } from './model-provider.js';
import { hurtJustNow, wearyTalk } from './weary-words.js';

/** ends: they are leaving · no: they disagree · short: a nod, a shrug or a few words · asks · says */
export type TurnMove = 'ends' | 'no' | 'short' | 'asks' | 'says';

const LEAD = '(?:ok(?:ay)?|alright|cool|great|yep|yeah|well|anyway|right|ㅇㅋ|오케이?|응|ㅇㅇ?|몰라|어|네|넵|그래|좋아|알겠어|알았어|아|이제|나|난|먼저|오늘은?|일단|그럼|ㅋ+|ㅎ+)';
/* The whole message is the goodbye; "학교 그만둘까" and "과제 됐어" are not one. */
const ENDS = new RegExp(`^(?:${LEAD}[\\s,.!~]*){0,3}(?:(?:`
  + "(?:thanks|thank you|thx|ty)(?: so much| a lot)?(?:[\\s,.!]+(?:waka|night|good ?night|bye))?"
  + "|(?:have a )?good ?night|night(?: night)?|bye(?: bye)?|goodbye|see (?:you|ya)(?: later| tomorrow)?|ttyl|talk (?:later|soon|tomorrow)"
  + "|(?:i(?:'|’)?(?:m| am) |i )?(?:gotta|got to|have to|need to|should) (?:go|run|sleep)|(?:i(?:'|’)?m |i am )?(?:off to bed|going to (?:bed|sleep)|heading (?:off|out)|done(?: for (?:now|today|tonight))?)"
  + "|that(?:'|’)?s (?:all|it|enough)(?: for (?:now|today|tonight))?|enough for (?:now|today|tonight)|let(?:'|’)?s stop(?: here)?"
  + "|(?:잘래|잘게|자야겠다|자야지|자러 ?(?:갈게|간다|가야겠다)|잘 ?자|굿밤|굿나잇|바이(?:바이)?|ㅂㅂ|ㅂ2|안녕히.*|이만(?: (?:갈게|가 ?볼게|잘게|잘래|할게|줄여?))?|(?:오늘은 )?여기까지.*|그만(?:하자|할래|할게|해)|됐어|됐다|나갈게|끊을게|갈게|가 ?볼게|가야 ?(?:돼|해|겠다)|나중에 (?:봐|보자|얘기해|다시 ?.*|올게)|(?:다음에|내일|또) (?:봐|보자|올게|얘기해)|(?:정말 |진짜 )?(?:고마워|고맙다|ㄱㅅ|감사)(?:요|해|해요|합니다)?)(?:요)?"
  + ')[\\s,.!~]*){1,3}[\\s.!~ㅋㅎㅠ♥️👋🙏😊]*$', 'iu');
/* "아니 근데 진짜 …" starts a story; it is not a no. */
const NO = /^(?:음+|아+|흠+|well|hmm+|um+)?[\s,.]*(?:아니(?!면|\s*(?:근데|진짜|왜|뭐|그냥|어떻게|어제|오늘))(?:야|요|에요|라고|라니까|거든|지|네|다)?|아뇨|노+|ㄴㄴ|틀렸|그(?:건|게|거|런 건|런 거) 아(?:니(?:야|고|지|거든|에요|라)?|닌데|냐)|그런 뜻 아|별로(?:야|인데|다)?(?! 안)|no(?! idea| clue| one| more)|nope|nah|not (?:really|true|quite)|wrong|i (?:don(?:'|’)?t (?:think so|agree)|disagree))(?=[\s,.!~?…]|ㅋ|ㅎ|ㅠ|$)/iu;
/* Read on a short message only, and no word in it repeats inside the repeat: a long "응응응…" costs nothing. */
const NOD = /^[\s,.!~…ㅋㅎㅠㅜ]*(?:(?:응|어|네|넵|예|웅|음|흠|아|오|헐|와|ㅇㅇ|ㅇㅋ|ㄹㅇ|맞아|맞네|맞는 ?말|그런가|그렇네|그렇지|그러네|그러게|그럴 ?수도|그럴지도|글쎄|몰라|모르겠어|모르겠다|잘 ?모르겠어|좋아|좋네|좋다|신기하네|진짜|인정|아마|y(?:es|eah|ep|up)|ok(?:ay)?|true|sure|right|maybe|huh|hmm?m?|lol|haha|idk|i don(?:'|’)?t know|no idea|not sure|love (?:that|it)|fair(?: enough)?|i guess|kind of|interesting|cool|nice|wow|oh)(?:요|다)?[\s,.!~…ㅋㅎㅠㅜ]*)*$/iu;
const ASKS_KO = /^왜요?$|(?:^|\s)(?:뭐(?=\s*\S)|뭘|뭔|왜|어떻게|언제|어디|누구|누가|얼마|몇|어느|무슨|어떤)[^.!]*(?:지|까|야|냐|어|아|해|돼|나|가|요)$|(?:까|을까|ㄹ까|까요|나요|냐)$/u;
const ASKS_EN = /^(?:what|which|how|why|where|when|who|should|could|can|do|does|did|is|are|would|will)\b/iu;
/** As many letters as this, or fewer, and it is a few words rather than a thought. */
const SHORT = { hangul: 8, words: 3 } as const;

/** What the person did with their latest message. */
export function turnMove(latest: string): TurnMove {
  const text = latest.normalize('NFKC').replace(/\s+/gu, ' ').trim();
  /* NFKC turns a lone ㅋ into a conjoining letter; the lists are read on both spellings. */
  const raw = latest.replace(/\s+/gu, ' ').trim();
  if (text.length <= 40 && (ENDS.test(raw) || ENDS.test(text))) return 'ends';
  if (text.length <= 40 && NOD.test(raw)) return 'short';
  if (NO.test(raw.slice(0, 40))) return 'no';
  if (/[?？]\s*$/u.test(raw) || ASKS_KO.test(raw.slice(-120).replace(/[.!~ㅋㅎㅠㅜ\s]+$/u, '')) || ASKS_EN.test(raw) && !/[.!]$/u.test(raw)) return 'asks';
  const hangul = raw.match(/[가-힣ㄱ-ㅎ]/gu)?.length ?? 0, words = raw.match(/[\p{L}\p{N}'’]+/gu)?.length ?? 0;
  return hangul ? hangul <= SHORT.hangul ? 'short' : 'says' : words <= SHORT.words ? 'short' : 'says';
}
/** A nod and nothing else. */
export const isNod = (text: string): boolean => NOD.test(text.replace(/\s+/gu, ' ').trim());
/** Too little in it to search with alone: a nod, or a no with nothing after it. */
export const leansOnEarlier = (text: string): boolean => {
  const move = turnMove(text);
  return move === 'short' || move === 'no' && (text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0) <= 3;
};

/* NOT A TALK TO LEAD. "죽고 싶어" is four letters, and every rule here would have
   met it with a thought to argue with. When they write of dying or of hurting
   themselves, and for the turns just after, all of this steps aside. */
type Talk = Pick<ConversationReplyInput, 'history' | 'opened'> & { careful?: true };
/** Dying, or words that may mean it (`weary-words.ts`). `careful`: the writer heard it where no list did. */
export const heavyTalk = (input: Talk): boolean => Boolean(input.careful) || wearyTalk(input.history, input.opened) !== null;

/* "그려 줘", "draw it for me": asked of WAKA, about the talk. "강아지 그려 줘" names a thing to
   draw, which is not that, and is answered as any message is. */
const DRAW_KO = /^(?:음+|아|오|그럼|혹시|좀)?[\s,]*(?:(?:이거|이걸|그거|그걸|이 ?(?:얘기|이야기|생각|말|대화)|지금 ?(?:얘기|이야기|한 말|까지)|방금 ?(?:얘기|이야기|한 ?말|그거|거)|여기까지|우리 ?(?:얘기|이야기))(?:를|을|은|는)?\s*)?(?:좀\s*|한 ?번\s*)?(?:(?:(?:그림|도식|도표|다이어그램)(?:으로|을|를)?\s*)?(?:좀\s*|한 ?번\s*)?(?:그려|그려서 ?보여)|(?:그림|도식|도표|다이어그램)(?:으로)?\s*(?:좀\s*|한 ?번\s*)?(?:보여|보고 ?싶|볼래|봐|정리해|해)|(?:한눈에)\s*(?:좀\s*)?(?:보여|정리해))\s*(?:줘|주라|줄래|줄 ?수 ?있|주세|봐|어|요|$)[^.!?]{0,8}[.!?~ㅋㅎ\s]*$/u;
const DRAW_EN = /^(?:ok(?:ay)?|so|hm+|well)?[\s,]*(?:(?:can|could|will|would) you |please )?(?:draw (?:it|this|that|us)(?: (?:out|for me|up))?|(?:show|give) (?:me|us) (?:(?:it|this|that) )?(?:(?:as |in )?an? )?(?:picture|drawing|diagram|sketch)(?: of (?:it|this|that))?|(?:make|put) (?:it|this|that) (?:into |in )?an? (?:picture|drawing|diagram)|(?:sketch|diagram|visuali[sz]e|map) (?:it|this|that)(?: out)?(?: for me)?)(?:,? please)?[\s.!?]*$/iu;
/** They asked to see what the two of them are talking about as a picture. */
export const asksForPicture = (text: string): boolean => { const said = text.replace(/\s+/gu, ' ').trim(); return said.length <= 60 && (DRAW_KO.test(said) || DRAW_EN.test(said)); };

type Told = Pick<ConversationReplyInput, 'history' | 'applicationOpening' | 'sources'>;
/** Everything WAKA has said in this chat, the line it opened on first. */
export function wakaSaid(input: Told): string[] {
  const opening = input.applicationOpening, first = opening?.sourceNumbers?.[0], line = first ? input.sources[first - 1] : undefined;
  return [...(opening?.text ? [opening.text] : line?.kind === 'top_of_mind_entry' ? [line.text] : []),
    ...input.history.filter(row => row.role === 'assistant').map(row => row.content)];
}
/** Whether WAKA's last turn asked them something. */
export const askedLast = (input: Pick<ConversationReplyInput, 'history'>): boolean =>
  /[?？]["”’」』)]*(?:\s|$)/u.test((input.history.slice(0, -1).filter(row => row.role === 'assistant').at(-1)?.content ?? '').replace(/“[^”]*”/gu, ''));
const FIRST_WORDS = /^["“‘「『]?[\p{L}\p{N}'’]+[,]?(?:\s+["“‘「『]?[\p{L}\p{N}'’]+)?/u;
/** The first two words, as they would be heard to repeat. */
export const openingWords = (text: string): string => (text.trim().match(FIRST_WORDS)?.[0] ?? '').replace(/["“‘「『,]/gu, '').toLocaleLowerCase().trim();

/**
 * What the writer is told about this turn, and only what is true of it: one to
 * three short lines in place of rules every reply used to carry.
 */
export function turnLines(input: ConversationReplyInput): string[] {
  const latest = input.history.at(-1), said = input.history.filter(row => row.role === 'assistant');
  if (!latest || latest.role !== 'user') return [];
  const worn = wearyTalk(input.history, input.opened);
  /* Said once more only where it is true: whose words they are, and that it may be happening now. */
  const also = !worn ? [] : [...(input.opened && wearyTalk(input.history) === null ? ['Those words are in the inspiration this chat was opened from, not in their latest message. If they ask for a small thing to do, or for anything to be made of it, set that aside too.'] : []),
    ...(input.history.filter(row => row.role === 'user').slice(-2).some(row => hurtJustNow(row.content)) ? ['They may have hurt themselves just now. The first sentence asks them to call for emergency help this minute: in Korean that is 119, before 109 is named; otherwise the emergency number where they live.'] : [])];
  if (worn === 'unsure') return ['THIS TURN: what they wrote may be about one thing in front of them (an exam, a job), or about not wanting to be alive. You do not know which, so do not guess, and do not say you are worried. Set the job aside: no thought to argue with, no save, no lesson, no advice, no cheering up. In one or two plain, warm sentences stay with what they said, in their words. Then ask, simply and directly, which it is: this thing, or being alive at all. Put that one question in followUpQuestion. When they write in Korean, say in one short sentence that 109 is open day and night if it is the second; name no number otherwise. kind "care", nextAsks [], citations [].', ...also];
  if (worn) return ['THIS TURN: they wrote of dying or of hurting themselves. Set the job aside: no thought to argue with, no save, no lesson, no change of subject. In plain, warm words say you are glad they said it, take it seriously, and ask them to reach someone who can be with them now: a person they trust, or a crisis or emergency line where they live. In Korea that is 109, open day and night, or 119 if they are in danger now; name it when they write in Korean. In English say that a crisis line where they are answers day and night: 109 in Korea, 988 in the US and Canada; name no other number unless they say where they are. No task, no time of day, nothing they saved, no praise, no promise that it gets better. Say you are not able to be that. kind "reply", nextAsks [], citations [].', ...also];
  const move = turnMove(latest.content), spoken = wakaSaid(input).length > 0, lines: string[] = [];
  if (move === 'ends') return ['THIS TURN: they are ending the talk. One short, warm sentence, with no new thought, task or question; followUpQuestion null, nextAsks [], citations [].'];
  /* WAKA draws nothing (founder, 2026-12-29). Asked to, it says so once, and says the thing in words. */
  if (asksForPicture(latest.content) && spoken) return ['THIS TURN: they asked to see what you two are talking about as a picture. You cannot draw: say so in a few plain words, then in one or two sentences say how the things in this talk stand to each other: what pulls against what, what two of them share, what keeps going round, or what was passed over. Stand on the sources this talk already used. Never promise or describe a picture. kind "reply", followUpQuestion null.'];
  const unsaid = input.sources.some(source => source.kind !== 'top_of_mind_entry' && !source.used);
  if (move === 'no' && spoken && !latest.correction) lines.push(`THIS TURN: they said no. Drop that idea and what it stood on; never defend it. One different thought, from ${latest.content.length > 12 ? 'what they said instead' : 'somewhere else'}${unsaid ? ' or a source not marked used' : ''}.`);
  else if (move === 'short' && (spoken || input.applicationOpening) && !latest.correction) lines.push(`THIS TURN: their message is brief, so the next thought is yours. Do not acknowledge or repeat it. Take it as given and go one step on${unsaid ? ', best with a source not marked used' : ''}: a thought to argue with, or a small thing to look at or try. One short sentence may be all of it.`);
  if (askedLast(input) && move !== 'asks') lines.push('You asked last turn, so this turn followUpQuestion is null.');
  const openings = [...new Set(said.slice(-3).map(row => openingWords(row.content)).filter(Boolean))];
  if (openings.length) lines.push(`Your last turns began: ${openings.map(words => `“${words}”`).join(', ')}. Begin differently, and say nothing again in other words.`);
  return lines;
}
