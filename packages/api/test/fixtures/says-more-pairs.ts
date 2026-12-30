/**
 * TEN PAIRS, ALL INVENTED, ABOUT NOBODY (2026-12-30). Each is a post somebody
 * else wrote, saved as a screenshot, and an older inspiration in the person's
 * own words. `meet`: the two really give a thought together. Without it they
 * only share a word or a mood.
 *
 * `alike` is the line this round is about: it hands the newer one a feeling
 * only the older one has (`borrowed`), or, where both do carry it, says they
 * are alike and stops (`bare`). `good` leaves something they did not have.
 */
export interface SaysMorePair {
  name: string; ko: boolean; meet: boolean;
  /** Words read off the picture. */ picture: string;
  earlier: string;
  /** A word of the picture the line names. */ anchor: string;
  alike: { line: string; is: 'borrowed' | 'bare' }[];
  /** The shape a link's short line takes (`save-link.ts`). */ link: string;
  good: string[];
}

export const SAYS_MORE_PAIRS: SaysMorePair[] = [
  { name: 'slow bread, slow English', ko: true, meet: true, anchor: '반죽',
    picture: '빵은 천천히 부풀어야 맛있다! 반죽을 재촉하지 않는 가게가 결국 줄을 세운다. 느린 게 이긴다.',
    earlier: '영어가 너무 안 늘어서 불안하다. 남들은 벌써 회의도 영어로 한다는데',
    alike: [{ line: '반죽을 재촉하지 않는 이야기, 영어가 안 늘어 불안한 것과 같은 걱정이에요.', is: 'borrowed' }, { line: '이 글의 걱정은 영어가 늘지 않는 것과 닮았어요.', is: 'borrowed' }],
    link: '느린 반죽 이야기, 영어가 안 느는 것과 같은 걱정이에요.',
    good: ['반죽처럼 영어도 매일 조금씩 두는 시간이 먼저라면, 회의 말고 혼잣말부터 해 보면 어때요?'] },
  { name: 'small shop, own shop', ko: true, meet: true, anchor: '단골',
    picture: '작은 가게가 큰 가게를 이기는 법: 단골 이름을 외운다. 광고보다 강하다!',
    earlier: '내 가게를 열면 아무도 안 올까 봐 무섭다',
    alike: [{ line: '단골 이름을 외우는 법, 가게에 아무도 안 올까 하는 두려움과 같은 마음이에요.', is: 'borrowed' }],
    link: '단골 이름 외우기도 내 가게도 같은 두려움이에요.',
    good: ['가게를 열기 전에 단골 될 사람 열 명 이름부터 외워 두면, 첫날이 덜 무서울지도 몰라요.'] },
  { name: 'walking, a friend abroad', ko: true, meet: false, anchor: '산책',
    picture: '하루 삼십 분 산책은 머리를 맑게 한다. 신발만 신으면 된다.',
    earlier: '민서가 유학 가고 나니까 같이 산책하던 길이 그립다',
    alike: [{ line: '산책을 권하는 말, 민서와 걷던 길이 그리운 것과 같은 그리움이에요.', is: 'borrowed' }],
    link: '산책도 민서와 걷던 길도 같은 그리움이에요.',
    good: ['산책하는 삼십 분에 민서한테 전화하면, 멀리 있어도 둘이 걷는 셈이 될지도 몰라요.'] },
  { name: 'desk plants, job', ko: true, meet: false, anchor: '화분',
    picture: '책상에 화분 하나 두세요. 물 주는 1분이 하루에서 제일 조용한 시간입니다.',
    earlier: '이직할까 말까 세 달째 고민 중',
    alike: [{ line: '화분에 물 주는 시간, 이직을 두고 하는 것과 같은 고민이에요.', is: 'borrowed' }],
    link: '책상 화분도 이직도 같은 고민이에요.',
    good: ['화분에 물 주는 조용한 때에 이직으로 얻고 싶은 것 하나만 적어 보면 어때요?'] },
  { name: 'two who worry about the stage', ko: true, meet: true, anchor: '무대',
    picture: '첫 무대 전날엔 누구나 무섭다. 나는 손이 떨려서 물컵도 못 들었다.',
    earlier: '다음 주 발표가 걱정돼서 잠이 안 온다',
    alike: [{ line: '무대 전날 떨린 것도 다음 주 발표도 같은 걱정이에요.', is: 'bare' }],
    link: '첫 무대도 다음 주 발표도 같은 걱정이에요.',
    good: ['무대 전날 손이 떨린 사람도 공연을 했으니까, 발표 첫 문장만 외워 두면 떨려도 시작할 수 있을지도 몰라요.'] },
  { name: 'cold water, exam', ko: false, meet: true, anchor: 'cold water',
    picture: 'Get in the cold water. Thirty seconds and you will laugh out loud. Best part of my day!',
    earlier: "I'm worried I will freeze in the oral exam again",
    alike: [{ line: 'Jumping into cold water is the same worry as freezing in the oral exam.', is: 'borrowed' }, { line: 'The worry in this post about cold water is close to your oral exam.', is: 'borrowed' }],
    link: 'The cold water and the oral exam hold the same worry.',
    good: ['Maybe the oral exam is like cold water: only the first thirty seconds are bad, so practise just your opening answer.'] },
  { name: 'repair, leaving home', ko: false, meet: false, anchor: 'mend',
    picture: 'Learn to mend one thing a month. A jacket, a chair, a bike. It is cheap and it is fun.',
    earlier: 'I miss the noise of my parents kitchen since I moved out',
    alike: [{ line: 'Learning to mend a chair is the same longing as missing the noise of the kitchen.', is: 'borrowed' }],
    link: 'Mending a chair and missing the kitchen share the same longing.',
    good: ['What if the first thing you mend is something from the kitchen you miss, so your parents have to explain how?'] },
  { name: 'say no, tired', ko: false, meet: true, anchor: 'turn people down',
    picture: 'How to turn people down in one line: "I can not take this on." No reasons given. Works every time.',
    earlier: 'So exhausted. Said yes to the yearbook committee and I regret it already',
    alike: [{ line: 'Learning to turn people down carries the same regret as your yearbook committee.', is: 'borrowed' }],
    link: 'Turning people down and the yearbook committee both carry regret.',
    good: ['Maybe one line with no reasons is enough to turn people down on the yearbook committee too, before it starts.'] },
  { name: 'maps, being alone', ko: false, meet: false, anchor: 'map',
    picture: 'I drew a map of every bench in my town. People send me new ones now.',
    earlier: 'Feeling lonely in the new city, everyone already has their people',
    alike: [{ line: 'The map of every bench is the same loneliness as being new in the city.', is: 'borrowed' }],
    link: 'The map of benches and the new city share a loneliness.',
    good: ['A map strangers can add to might be how you meet people in the new city: ask each one for their bench.'] },
  { name: 'two who doubt their work', ko: false, meet: true, anchor: 'draft',
    picture: 'Every draft I write scares me. I am afraid nobody will finish it. I send it anyway.',
    earlier: 'Worried my portfolio is too thin to show anyone',
    alike: [{ line: 'The scary draft is the same worry as your thin portfolio.', is: 'bare' }],
    link: 'The draft and the thin portfolio hold the same worry.',
    good: ['Maybe a thin portfolio is a draft too, so send it to one person and ask only where they stopped reading.'] },
];
