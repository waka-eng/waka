/**
 * SHARP, ONE-SIDED, OR FITS ANYONE: the principle fixture set (goal
 * `principles-find-people`, phase 1).
 *
 * Sixty principle statements written by hand for this file, thirty in English
 * and thirty in Korean, each resting on the two saves it would be distilled
 * from. Nobody's real saves or principles are here.
 *
 *   - `tradeoff`: the statement says what is chosen and what it is chosen
 *     over, and the passed-over option (`over`) is in the saves. A reasonable
 *     person could choose the other way.
 *   - `one_sided`: the statement names the person's own things and chooses
 *     nothing over anything. Concrete, theirs, and not yet a choice.
 *   - `generic`: advice that would be true of anyone who saved anything. Two
 *     in each language wear a trade-off's shape ("courage over comfort") with
 *     nothing of the person's in it.
 *
 * The labels are the writer's intent, standing in for a judge. The sibling
 * of this file for readings is `specific-readings.ts`.
 */
export type PrincipleSharpnessKind = 'tradeoff' | 'one_sided' | 'generic';

export interface PrincipleSharpnessFixture {
  id: string;
  locale: 'en-US' | 'ko-KR';
  kind: PrincipleSharpnessKind;
  saves: string[];
  statement: string;
  /** The passed-over option, as the writer would return it; absent for a one-sided rule. */
  over?: string;
}

const en = (kind: PrincipleSharpnessKind, id: string, saves: string[], statement: string, over?: string): PrincipleSharpnessFixture =>
  ({ id, locale: 'en-US', kind, saves, statement, ...(over ? { over } : {}) });
const ko = (kind: PrincipleSharpnessKind, id: string, saves: string[], statement: string, over?: string): PrincipleSharpnessFixture =>
  ({ id, locale: 'ko-KR', kind, saves, statement, ...(over ? { over } : {}) });

export const principleSharpnessFixtures: PrincipleSharpnessFixture[] = [
  /* ── a real choice, English ─────────────────────────────────────────── */
  en('tradeoff', 'small-tool', ['Deleted the project suite again. A text file and one small tool did the job.', 'Third time this year a small tool beat the platform we pay for.'],
    'Reach for the small tool over the platform.', 'the platform'),
  en('tradeoff', 'chapter-stage', ['Turned down the keynote to finish the chapter draft.', 'A finished chapter helps more readers than another stage.'],
    'Finish the chapter before taking the stage.', 'the stage'),
  en('tradeoff', 'slow-train', ['Took the slow train instead of the flight and wrote the whole way.', 'The flight saves hours and I arrive with nothing written.'],
    'Take the slow train over the flight when there is writing to do.', 'the flight'),
  en('tradeoff', 'joints-rush', ['Told the client no on the rush job so the cabinet joints could cure.', 'A rush job always shows in the joints a year later.'],
    'Let the joints cure rather than take the rush job.', 'the rush job'),
  en('tradeoff', 'home-table', ['Cooked for six at home instead of booking the restaurant. Everyone stayed until midnight.', 'The restaurant is easier, but nobody lingers there.'],
    'Cook at home instead of booking the restaurant when friends come.', 'booking the restaurant'),
  en('tradeoff', 'repair-bike', ['Fixed the derailleur on the old bike myself rather than buying the new model.', 'A repair teaches me the machine. Buying teaches me nothing.'],
    'Repair the old bike before buying a new bike.', 'buying a new bike'),
  en('tradeoff', 'junior-slides', ['Asked the junior to present to the board instead of doing it myself.', 'My slides would have been smoother. Her presenting mattered more.'],
    'Hand the presenting to the junior rather than polish my own slides.', 'my own slides'),
  en('tradeoff', 'dog-ride', ['Skipped the group ride to walk the dog the long way round the reservoir.', 'The group ride is faster company, the dog is better company.'],
    'Walk the dog the long way over joining the group ride.', 'the group ride'),
  en('tradeoff', 'letter-email', ['Wrote the letter by hand. The email draft stayed unsent.', 'Grandpa keeps every letter in a tin. Nobody keeps an email.'],
    'Write the letter by hand over sending the email.', 'the email'),
  en('tradeoff', 'school-walk', ['Chose the night shift at the bakery so mornings stay free for the school walk.', 'The day shift pays more, but I would miss the school walk.'],
    'Keep the school walk over the day shift.', 'the day shift'),

  /* ── theirs, and no choice in it, English ───────────────────────────── */
  en('one_sided', 'boat-shed', ['Sanded the cedar planks again tonight, radio on low.', 'The boat shed is where the week goes quiet.'],
    'Keep making time for the boat shed and the cedar planks.'),
  en('one_sided', 'call-mom', ['Called mom on the walk home, like every Thursday.', 'She told me the garden tomatoes are in.'],
    'Call mom on the walk home.'),
  en('one_sided', 'napkin-plan', ['Sketched the cafe floor plan on a napkin again.', 'Measured the counter twice before touching the sketch.'],
    'Measure the counter and sketch the plan by hand.'),
  en('one_sided', 'river-loop', ['Ran the river loop before sunrise.', 'The river loop clears my head.'],
    'Run the river loop early.'),
  en('one_sided', 'bedtime-chapter', ['Read the kids one more chapter at bedtime.', 'They asked for the dragon book again.'],
    'Read the kids a chapter at bedtime.'),
  en('one_sided', 'pantry-jars', ['Labelled every jar in the pantry.', 'Pickled the last of the radishes.'],
    'Keep pickling the radishes and labelling the jars.'),
  en('one_sided', 'cello-scales', ['Practised the cello scales until the kettle boiled.', 'The teacher says scales come first.'],
    'Practise the cello scales daily.'),
  en('one_sided', 'volunteer-letter', ['Wrote the weekly letter to the volunteers.', 'The volunteers said the letter is how they know what happened.'],
    'Keep writing the weekly letter to the volunteers.'),
  en('one_sided', 'fence-ladder', ['Fixed the fence next door with leftover timber.', 'Lent the ladder to the house across the street.'],
    'Help next door with the fence and the ladder.'),
  en('one_sided', 'climb-diary', ['Logged every climb in the paper diary.', 'The diary shows which routes I avoid.'],
    'Log every climb in the diary.'),

  /* ── fits anyone, English ───────────────────────────────────────────── */
  en('generic', 'true-self', ['Left my job at the agency today.', 'Signed a lease on the apartment.'],
    'Stay true to yourself.'),
  en('generic', 'passion-process', ['Coffee with a friend about the bakery idea.', 'Looked up oven prices.'],
    'Follow your passion and trust the process.'),
  en('generic', 'family-first', ['Long call with my sister about dad.', 'Booked the train home for the holidays.'],
    'Put family first.'),
  en('generic', 'work-matters', ['Worked late on the launch deck again.', 'Team dinner after the launch.'],
    'Do work that matters with people who care.'),
  en('generic', 'keep-learning', ['Started learning Spanish on the bus.', 'Bought a grammar book.'],
    'Never stop learning.'),
  en('generic', 'good-friend', ['Friends came over for board games.', 'Helped a friend move flats.'],
    'Be a good friend.'),
  en('generic', 'health-body', ['Morning yoga, felt stiff.', 'Slept badly, skipped the gym.'],
    'Take care of your health and rest when you are tired.'),
  en('generic', 'courage-comfort', ['Finished the quarterly report.', 'The manager praised the budget model.'],
    'Choose courage over comfort.', 'comfort'),
  en('generic', 'help-others', ['Donated to the food bank.', 'Volunteered at the shelter kitchen.'],
    'Help others whenever you can.'),
  en('generic', 'meaningful-things', ['Sketched a logo for the corner shop.', 'Watched a documentary about typography.'],
    'Build meaningful things over empty ones.', 'empty ones'),

  /* ── a real choice, Korean ──────────────────────────────────────────── */
  ko('tradeoff', 'ko-small-tool', ['협업 플랫폼을 또 지웠다. 텍스트 파일 하나와 작은 도구로 충분했다.', '올해만 세 번째로 작은 도구가 플랫폼을 이겼다.'],
    '플랫폼보다 작은 도구를 먼저 집는다.', '플랫폼'),
  ko('tradeoff', 'ko-draft-stage', ['강연 요청을 거절하고 원고 한 장을 마쳤다.', '무대에 한 번 더 서는 것보다 원고가 더 오래 남는다.'],
    '무대보다 원고를 먼저 끝낸다.', '무대'),
  ko('tradeoff', 'ko-slow-train', ['비행기 대신 기차를 탔다. 가는 내내 글을 썼다.', '비행기는 빠르지만 내려서 남는 글이 없다.'],
    '쓸 글이 있으면 비행기보다 느린 기차를 탄다.', '비행기'),
  ko('tradeoff', 'ko-joints-rush', ['급한 주문을 거절하고 이음새가 마를 때까지 기다렸다.', '급한 주문은 일 년 뒤에 이음새에서 티가 난다.'],
    '급한 주문보다 이음새가 마르는 시간을 지킨다.', '급한 주문'),
  ko('tradeoff', 'ko-home-table', ['식당 예약 대신 집에서 여섯 명 밥을 했다. 다들 자정까지 있었다.', '식당은 편하지만 아무도 오래 앉아 있지 않는다.'],
    '친구들이 오면 식당 예약 말고 집에서 밥을 차린다.', '식당 예약'),
  ko('tradeoff', 'ko-repair-bike', ['새 자전거를 사는 대신 변속기를 직접 고쳤다.', '자전거를 고치면 기계를 알게 되고, 사면 아무것도 모른다.'],
    '새 자전거를 사기보다 변속기부터 고쳐 본다.', '새 자전거'),
  ko('tradeoff', 'ko-junior-slides', ['임원 보고를 후배에게 맡겼다.', '내 장표가 더 매끈했겠지만 후배가 발표하는 게 더 중요했다.'],
    '내 장표를 다듬기보다 후배에게 발표를 맡긴다.', '내 장표'),
  ko('tradeoff', 'ko-dog-ride', ['동호회 라이딩을 빠지고 강아지와 저수지를 한 바퀴 돌았다.', '동호회는 빠르고, 강아지는 느려서 좋다.'],
    '동호회 라이딩보다 강아지와 걷는 먼 길을 고른다.', '동호회 라이딩'),
  ko('tradeoff', 'ko-letter-text', ['문자 대신 손편지를 썼다.', '할아버지는 편지를 양철통에 모은다. 문자는 아무도 안 모은다.'],
    '문자 대신 손편지를 쓴다.', '문자'),
  ko('tradeoff', 'ko-school-walk', ['아이들 등굣길을 같이 걸으려고 빵집 야간 근무를 골랐다.', '주간 근무가 돈은 더 되지만 등굣길을 놓친다.'],
    '주간 근무보다 아이들 등굣길을 지킨다.', '주간 근무'),

  /* ── theirs, and no choice in it, Korean ────────────────────────────── */
  ko('one_sided', 'ko-boat-shed', ['오늘도 삼나무 판재를 사포질했다. 라디오는 작게.', '배 창고에 가면 한 주가 조용해진다.'],
    '배 창고와 삼나무 판재에 시간을 낸다.'),
  ko('one_sided', 'ko-call-mom', ['목요일마다 퇴근길에 엄마한테 전화한다.', '엄마가 텃밭 토마토가 익었다고 했다.'],
    '퇴근길에 엄마한테 전화한다.'),
  ko('one_sided', 'ko-napkin-plan', ['카페 평면도를 또 냅킨에 그렸다.', '카운터 길이를 두 번 쟀다.'],
    '카운터를 재고 평면도는 손으로 그린다.'),
  ko('one_sided', 'ko-river-run', ['해 뜨기 전에 강변을 한 바퀴 뛰었다.', '강변을 뛰면 머리가 맑아진다.'],
    '아침 일찍 강변을 뛴다.'),
  ko('one_sided', 'ko-bedtime-book', ['자기 전에 아이들에게 책을 한 장 더 읽어줬다.', '아이들이 또 용 나오는 책을 골랐다.'],
    '자기 전에 아이들에게 책을 읽어준다.'),
  ko('one_sided', 'ko-pickle-jars', ['장아찌 병마다 이름표를 붙였다.', '남은 무로 장아찌를 담갔다.'],
    '장아찌를 담그고 병에 이름표를 붙인다.'),
  ko('one_sided', 'ko-cello-scales', ['주전자가 끓을 때까지 첼로 음계를 연습했다.', '선생님이 음계가 매일 먼저라고 했다.'],
    '첼로 음계를 매일 연습한다.'),
  ko('one_sided', 'ko-volunteer-letter', ['봉사자들에게 주간 편지를 썼다.', '봉사자들이 편지를 보고 한 주를 안다고 했다.'],
    '봉사자들에게 주간 편지를 꾸준히 쓴다.'),
  ko('one_sided', 'ko-fence-ladder', ['남은 목재로 옆집 울타리를 고쳤다.', '앞집에 사다리를 빌려줬다.'],
    '울타리와 사다리로 옆집을 돕는다.'),
  ko('one_sided', 'ko-climb-diary', ['등반할 때마다 일지에 적는다.', '일지를 보면 내가 피하는 루트가 보인다.'],
    '등반은 매번 일지에 적는다.'),

  /* ── fits anyone, Korean ────────────────────────────────────────────── */
  ko('generic', 'ko-true-self', ['오늘 회사를 그만뒀다.', '원룸 계약서에 도장을 찍었다.'],
    '나 자신에게 솔직하게 산다.'),
  ko('generic', 'ko-inner-voice', ['친구랑 빵집 얘기하며 커피를 마셨다.', '오븐 가격을 찾아봤다.'],
    '과정을 믿고 마음의 소리를 따른다.'),
  ko('generic', 'ko-family-first', ['언니랑 아빠 얘기로 길게 통화했다.', '명절 기차표를 끊었다.'],
    '가족이 먼저다.'),
  ko('generic', 'ko-work-matters', ['출시 자료 때문에 또 야근했다.', '출시 끝나고 팀 회식.'],
    '좋은 사람들과 의미 있는 일을 한다.'),
  ko('generic', 'ko-keep-learning', ['버스에서 스페인어 공부를 시작했다.', '문법책을 샀다.'],
    '배움을 멈추지 않는다.'),
  ko('generic', 'ko-good-friend', ['친구들이 와서 보드게임을 했다.', '친구 이사를 도왔다.'],
    '좋은 친구가 된다.'),
  ko('generic', 'ko-health-body', ['아침 요가, 몸이 뻣뻣했다.', '잠을 설쳐서 헬스장을 걸렀다.'],
    '건강을 챙기고 피곤하면 쉰다.'),
  ko('generic', 'ko-courage-comfort', ['분기 보고서를 끝냈다.', '팀장이 예산 모델을 칭찬했다.'],
    '편안함보다 용기를 고른다.', '편안함'),
  ko('generic', 'ko-help-others', ['푸드뱅크에 기부했다.', '쉼터 급식 봉사를 했다.'],
    '할 수 있을 때마다 남을 돕는다.'),
  ko('generic', 'ko-meaningful-things', ['동네 가게 로고를 그려줬다.', '서체 다큐를 봤다.'],
    '빈 것보다 의미 있는 것을 만든다.', '빈 것'),
];
