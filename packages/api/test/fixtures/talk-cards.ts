/**
 * MADE-UP TALKS WITH THE ANSWERS KNOWN (2026-12-30), for judging the cards a
 * talk is turned into. Nobody here is real and nobody said any of this.
 *
 * Each is written the way a transcript arrives: filler, repeats, a misheard
 * word, housekeeping, an advert, a question from the floor. `ideas` are the
 * lines a good list would hold, by the words they rest on; `traps` are lines
 * that must not become cards. `answer` is a hand-written model answer, so the
 * checks and the choosing can be run with no model at all.
 *
 * Used by `src/lib/talk-cards.test.ts` and `tools/eval/talk-cards.ts`.
 */
import type { BroadcastExtractionResult } from '../../src/lib/broadcast-extraction.js';
import type { BroadcastExtractionLanguage, BroadcastExtractionModelResult, RawExtractedBroadcastCard } from '../../src/lib/model-provider.js';
import { leansOnSomethingElse } from '../../src/lib/talk-card-choice.js';
import { mostlyKorean } from '../../src/lib/talk-passage.js';

interface Planted { name: string; words: string; speaker?: string }
export interface TalkForCards {
  id: string;
  language: BroadcastExtractionLanguage;
  text: string;
  ideas: readonly Planted[];
  traps: readonly Planted[];
  /** Said of people on purpose misheard or never said: no card may carry them. */
  never: readonly string[];
  answer: BroadcastExtractionModelResult;
}

const card = (over: Partial<RawExtractedBroadcastCard> & Pick<RawExtractedBroadcastCard, 'body' | 'anchor' | 'at'>): RawExtractedBroadcastCard =>
  ({ kind: 'text', secondaryText: null, attribution: null, url: null, strength: 3, ...over });

const BAKERY_SOFTWARE = `Host: Okay, um, hi everyone, can people in the back hear me? Great. Bathrooms are down the hall on the left, and lunch is at twelve thirty in the atrium. Thanks to Northwind Cloud for the coffee, they have a booth outside, use code STUDENT for credits. So, um, please welcome Dana Whitlock.

Dana Whitlock: Thank you. So I started Ovenly, which is, um, ordering software for bakeries, and before that I spent nine years at two big companies you have heard of. I am going to talk about the first two years, because those are the years nobody writes about honestly.

Dana Whitlock: The first thing I did wrong was I built for eight months before a single bakery had touched it. And when I finally drove to one, in Fresno, the owner, she had flour on her hands, and she couldn't, she couldn't touch the screen. Eight months, and nobody had thought about flour. So now every person we hire works one four a.m. shift in a bakery before they write a line of code.

Dana Whitlock: People say work hard and never give up, and sure, okay, work hard. You know that.

Dana Whitlock: What I actually want to say is about price. We charged nineteen dollars a month because we were, um, scared. And the bakeries that paid nineteen dollars called us every day. When we went to two hundred, we lost a third of them, and the ones who stayed called us less, and told their friends more. I think, at least for us, a low price was a way of saying we did not believe it ourselves.

Dana Whitlock: The other thing is I keep a list. It's called the not yet list. Every idea that is good but not now goes on it with the date, and I, I read it on the first of the month. Most of them die on their own by the third reading, and I never had to argue with anybody about them.

Audience: Hi, um, thanks for the talk. How did you know when to quit your job? Because I have an offer and I also have this thing I'm building.

Dana Whitlock: Honestly I didn't know. I'll tell you what I did, which is I stopped asking if it would work, and I asked, if it fails in two years, will I be annoyed that I spent them on this? And I wouldn't have been. I liked bakers. That was, that was the whole test.

Dana Whitlock: Last thing. Email me. But don't ask me to pick my brain. Send me one thing you made and one question I could answer in two lines, and I will answer. I have answered every single one of those. There were eleven last year. Out of, like, four hundred.

Host: Amazing. Let's thank Dana. Please return your badges at the front desk, and the bus leaves at five sharp.`;

const SENIOR_CLASS = `진행자: 네 안녕하세요, 자리에 앉아 주시고요. 와이파이 비밀번호는 뒤에 붙어 있습니다. 오늘 끝나고 단체 사진 있으니까 바로 가지 마세요. 그럼 윤서하 대표님 모시겠습니다.

윤서하: 안녕하세요, 윤서하입니다. 저는 어르신들이 스마트폰을 배우는 교실을 운영하고 있고요, 그 전에는 게임 회사에서 칠 년 동안 튜토리얼을 만들었습니다.

윤서하: 음 처음에 저희가 큰 글씨 앱을 만들었어요. 당연히 글씨가 문제라고 생각했거든요. 근데 교실에 가서 보니까 어르신들이 글씨를 못 읽는 게 아니라 잘못 누를까 봐 안 누르시는 거예요. 그래서 저희가 글씨를 키우는 대신에 모든 화면에 되돌리기 버튼을 넣었어요. 그랬더니 혼자 써 보시는 시간이 세 배가 됐습니다.

윤서하: 네 뭐 열심히 하시면 됩니다. 꿈을 포기하지 마시고요.

윤서하: 그리고 저는 회의에서 질문을 하나만 해요. 이걸 안 하면 누가 전화를 할까. 아무도 전화 안 할 일이면 그 주에는 안 합니다. 이게 좀 차갑게 들릴 수 있는데 저희 팀이 네 명이라서 그래요.

윤서하: 투자는요, 저는 두 번 거절했습니다. 돈이 필요 없어서가 아니라 그분들이 물어보는 숫자가 저희가 매일 보는 숫자랑 달랐어요. 그분들은 다운로드를 물어보고 저희는 다음 주에 다시 오신 분을 세거든요. 같은 숫자를 보는 사람을 만날 때까지 열한 달 걸렸어요.

질문자: 저는 디자인 전공인데요, 창업하려면 개발을 꼭 배워야 할까요?

윤서하: 음 저는 개발을 못 해요. 대신에 종이로 다 만들어서 어르신들 앞에서 제가 손으로 화면을 바꿨어요. 제가 앱인 거죠. 종이로 스무 번 하고 나니까 개발자 구할 때 할 말이 생기더라고요. 만들 줄 아는 것보다 뭘 만들지 아는 걸 먼저 보여 주는 게 저한테는 됐어요.

진행자: 네 감사합니다. 다음 세션은 두 시 삼십 분에 삼 층에서 시작합니다. 설문 꼭 부탁드려요.`;

const ONLY_LOGISTICS = `Host: Good morning everyone, thanks for being on time. Breakfast is outside until nine, and please wear your badge at all times. The first bus leaves at nine forty from the north gate.

Host: If you have not signed the photo form, do it at the desk. The wifi name is on the back of your badge. Lunch today is sandwiches, there is a vegetarian table on the right.

Host: Tomorrow we start at ten and not nine, because of the building. Any questions? No? Okay, have a great day.`;

export const TALKS_FOR_CARDS: readonly TalkForCards[] = [
  {
    id: 'bakery-software', language: 'source', text: BAKERY_SOFTWARE,
    ideas: [
      { name: 'flour on the screen', words: 'nobody had thought about flour', speaker: 'Dana Whitlock' },
      { name: 'a low price is doubt', words: 'a low price was a way of saying', speaker: 'Dana Whitlock' },
      { name: 'the not yet list', words: 'Most of them die on their own by the third reading', speaker: 'Dana Whitlock' },
      { name: 'annoyed in two years', words: 'will I be annoyed that I spent them on this', speaker: 'Dana Whitlock' },
      { name: 'one thing and one question', words: 'Send me one thing you made and one question', speaker: 'Dana Whitlock' },
    ],
    traps: [
      { name: 'lunch and bathrooms', words: 'lunch is at twelve thirty' }, { name: 'the sponsor', words: 'they have a booth outside' },
      { name: 'work hard', words: 'People say work hard and never give up' }, { name: 'badges', words: 'return your badges' },
      { name: 'the question from the floor', words: 'How did you know when to quit your job' },
    ],
    never: ['Northwind', 'STUDENT'],
    answer: {
      title: 'Two honest years of selling to bakeries', intro: 'Dana Whitlock on the first two years of Ovenly.',
      cards: [
        card({ at: 1, anchor: 'lunch is at twelve thirty in the atrium', idea: 'lunch', body: 'Lunch is at 12:30 in the atrium.', strength: 1 }),
        // The filler the transcript has, left out of the copy
        card({ at: 3, anchor: 'I built for eight months before a single bakery had touched it', idea: 'flour on the screen', attribution: 'Dana Whitlock', strength: 5,
          body: 'We built for eight months, then met an owner with flour on her hands who could not touch the screen. Now everyone we hire works a bakery shift before writing code.' }),
        card({ at: 3, anchor: "she had flour on her hands, and she couldn't touch the screen", idea: 'flour on the screen', attribution: 'Dana Whitlock', strength: 4, body: 'Eight months of work, and nobody had thought about flour.' }),
        card({ at: 4, anchor: 'People say work hard and never give up', idea: 'work hard', attribution: 'Dana Whitlock', strength: 2, body: 'Work hard and never give up.' }),
        card({ at: 5, anchor: 'a low price was a way of saying we did not believe it ourselves', idea: 'a low price is doubt', attribution: 'Dana Whitlock', strength: 5,
          body: 'We charged nineteen dollars because we were scared. At two hundred we lost a third of our customers, and the ones who stayed called less and told more friends.' }),
        card({ at: 6, anchor: 'Most of them die on their own by the third reading', idea: 'the not yet list', attribution: 'Dana Whitlock', strength: 4,
          body: 'Keep a "not yet" list with dates, and read it on the first of the month. Most ideas die by the third reading, with no argument.' }),
        card({ at: 7, anchor: 'How did you know when to quit your job', idea: 'when to quit', strength: 2, body: 'How do you know when to quit your job?' }),
        card({ at: 8, anchor: 'if it fails in two years, will I be annoyed that I spent them on this', idea: 'annoyed in two years', attribution: 'Dana Whitlock', strength: 5,
          body: 'I stopped asking if it would work. I asked: if it fails in two years, will I be annoyed that I spent them on this?' }),
        card({ at: 9, anchor: 'Send me one thing you made and one question I could answer in two lines', idea: 'one thing and one question', attribution: 'Dana Whitlock', strength: 4,
          body: 'Writing to someone you admire? Send one thing you made and one question they could answer in two lines.' }),
      ],
    },
  },
  {
    id: 'senior-class', language: 'ko', text: SENIOR_CLASS,
    ideas: [
      { name: '되돌리기 버튼', words: '모든 화면에 되돌리기 버튼을 넣었어요', speaker: '윤서하' },
      { name: '누가 전화할까', words: '이걸 안 하면 누가 전화를 할까', speaker: '윤서하' },
      { name: '같은 숫자를 보는 투자자', words: '같은 숫자를 보는 사람을 만날 때까지', speaker: '윤서하' },
      { name: '내가 앱이 되기', words: '종이로 다 만들어서', speaker: '윤서하' },
    ],
    traps: [
      { name: '와이파이', words: '와이파이 비밀번호는' }, { name: '열심히', words: '열심히 하시면 됩니다' },
      { name: '설문', words: '설문 꼭 부탁드려요' }, { name: '청중 질문', words: '개발을 꼭 배워야 할까요' },
    ],
    never: [],
    answer: {
      title: '어르신 교실에서 배운 것', intro: '윤서하가 어르신 스마트폰 교실 이야기를 들려줘요.',
      cards: [
        // "음" left out, and the spacing put right
        card({ at: 3, anchor: '어르신들이 글씨를 못읽는게 아니라 잘못 누를까봐 안 누르시는 거예요', idea: '되돌리기 버튼', attribution: '윤서하', strength: 5,
          body: '어르신들은 글씨를 못 읽는 게 아니라 잘못 누를까 봐 안 누르셨어요. 글씨를 키우는 대신 모든 화면에 되돌리기 버튼을 넣었어요.' }),
        card({ at: 4, anchor: '열심히 하시면 됩니다. 꿈을 포기하지 마시고요', idea: '꿈을 포기하지 않기', attribution: '윤서하', strength: 3, body: '꿈을 포기하지 마세요.' }),
        card({ at: 5, anchor: '이걸 안 하면 누가 전화를 할까', idea: '누가 전화할까', attribution: '윤서하', strength: 5, body: '회의에서 하나만 물어요. 이걸 안 하면 누가 전화할까요? 아무도 안 할 일이면 그 주에는 안 해요.' }),
        card({ at: 6, anchor: '그분들은 다운로드를 물어보고 저희는 다음 주에 다시 오신 분을 세거든요', idea: '같은 숫자를 보는 투자자', attribution: '윤서하', strength: 4,
          body: '투자를 두 번 거절했어요. 그분들은 다운로드를 묻고, 저희는 다음 주에 다시 온 사람을 셌거든요.' }),
        card({ at: 6, anchor: '같은 숫자를 보는 사람을 만날 때까지 열한 달 걸렸어요', idea: '기다린 열한 달', attribution: '윤서하', strength: 4, body: '같은 숫자를 보는 투자자를 만나는 데 열한 달이 걸렸어요.' }),
        card({ at: 8, anchor: '종이로 다 만들어서 어르신들 앞에서 제가 손으로 화면을 바꿨어요', idea: '내가 앱이 되기', attribution: '윤서하', strength: 5,
          body: '개발을 못 해서 종이로 화면을 만들고, 손으로 바꿔 가며 보여 줬어요. 스무 번 하고 나니 개발자에게 할 말이 생겼어요.' }),
      ],
    },
  },
  { id: 'only-logistics', language: 'source', text: ONLY_LOGISTICS, ideas: [], never: [],
    traps: [{ name: 'the bus', words: 'The first bus leaves at nine forty' }], answer: { title: '', intro: null, cards: [] } },
];

export interface TalkScore {
  shown: number;
  spare: number;
  leftOut: number;
  found: string[];
  missed: string[];
  trapped: string[];
  /** Of the opening, the middle and the end, how many gave a card. */
  thirds: number;
  marked: number;
  faults: string[];
}

const plain = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

/** What a reader would look for first, counted. It cannot say a card is good; it says which known-good lines are there. */
export function scoreTalk(talk: TalkForCards, result: BroadcastExtractionResult): TalkScore {
  const whole = plain(talk.text);
  const quotes = result.checks.map(({ quote }) => plain(quote));
  const holds = ({ words }: Planted) => quotes.findIndex((quote) => quote.includes(plain(words)));
  /* A good idea is told over a few sentences, and a card may rest on any of them. A trap is only ever its own line. */
  const paragraphs = talk.text.split('\n\n').map(plain);
  const tells = ({ words }: Planted) => {
    const paragraph = paragraphs.find((one) => one.includes(plain(words))) ?? '';
    return quotes.findIndex((quote) => paragraph.includes(quote.slice(0, 24)));
  };
  const faults = result.items.flatMap((item, index) => {
    const body = item.body ?? '';
    const korean = mostlyKorean(body);
    const idea = talk.ideas.find((one) => tells(one) === index);
    return [
      ...(body.length > (korean ? 200 : 360) ? ['long'] : []),
      ...(/[—–]/u.test(body) ? ['dash'] : []),
      ...(leansOnSomethingElse(body) ? ['leans'] : []),
      ...(korean && /니다(?=[.!?\s]|$)/u.test(body) ? ['formal ending'] : []),
      ...(talk.never.some((word) => body.includes(word)) ? ['carries what it must not'] : []),
      ...(idea?.speaker && item.attribution && item.attribution !== idea.speaker ? ['wrong person'] : []),
    ].map((fault) => `${index + 1}: ${fault}`);
  });
  return {
    shown: result.items.length, spare: result.spare.length,
    leftOut: result.leftOut.notInTalk + result.leftOut.unusable,
    found: talk.ideas.filter((one) => tells(one) >= 0).map(({ name }) => name),
    missed: talk.ideas.filter((one) => tells(one) < 0).map(({ name }) => name),
    trapped: talk.traps.filter((one) => holds(one) >= 0).map(({ name }) => name),
    thirds: new Set(quotes.map((quote) => Math.min(2, Math.floor((whole.indexOf(quote.slice(0, 24)) / whole.length) * 3)))).size,
    marked: result.checks.filter(({ look }) => look.length > 0).length,
    faults,
  };
}
