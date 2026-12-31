/** THIRTY PAIRS, TO COUNT WHAT CODE SAYS THEY SHARE (2026-12-29; until 2026-12-30 it was lit). Twenty Korean, ten
 * English, every word invented for this file. `own` and `earlier` are two
 * inspirations as they are shown, `line` what stands under them. `may` is what
 * a careful reader would accept as lit on each side: anything lit outside it
 * is wrong, and an empty `may` means nothing there is truthful to light by
 * code alone (the two meet in meaning, or only in a word any two could hold,
 * or in one spelling that is two words). Used by `shared-words.test.ts`. */
export interface LitCase { name: string; own: string; earlier: string; line: string | null; may: { own: string[]; earlier: string[] } }
const one = (name: string, own: string, earlier: string, line: string | null, mayOwn: string[] = [], mayEarlier: string[] = mayOwn): LitCase => ({ name, own, earlier, line, may: { own: mayOwn, earlier: mayEarlier } });

export const KOREAN_PAIRS: LitCase[] = [
  one('the line quotes 아직', '길을 물었더니 그 사람이 한참 있다가 “저도 아직 몰라요”라고 했다. 둘 다 웃었다.', '새벽 네 시, 빵집에 불이 켜져 있었다. 문 열려면 아직 멀었는데.', '둘 다 ‘아직’에서 멈췄어요.', ['아직']),
  one('아직 in both, and the line is about something else', '설거지하면서 같은 노래를 세 번 들었다. 가사는 아직도 모른다.', '새벽 네 시, 빵집에 불이 켜져 있었다. 문 열려면 아직 멀었는데.', '혼자 있는 시간에 귀와 눈이 열려요.'),
  one('one verb, two endings, named by the line', '버스가 끊겨서 정류장에서 한 시간을 기다렸다.', '동생은 라면이 익기를 기다리는 동안 아무 말도 안 한다.', '둘 다 기다리면서 조용해져요.', ['기다렸다'], ['기다리는']),
  one('one verb, two endings, no line', '할머니는 화분마다 이름을 붙이고 말을 걸었다.', '전학 간 첫날, 짝이 내 지우개에 이름을 붙여 줬다.', null, ['이름', '붙이고', '이름을 붙이고'], ['이름', '붙여', '이름을 붙여', '이름을 붙여 줬다']),
  one('르 changes its shape', '설거지하면서 같은 노래를 세 번 들었다. 가사는 아직도 모른다.', '길을 물었더니 그 사람이 한참 있다가 “저도 아직 몰라요”라고 했다.', '모르는 채로도 계속하네요.', ['모른다'], ['몰라요']),
  one('a noun under two particles', '우산을 두고 나왔는데 비가 그쳤다.', '모르는 아이가 우산 반쪽을 내밀었다.', null, ['우산']),
  one('the line names a different word in each', '무대가 끝나고 의자를 접던 사람이 콧노래를 불렀다.', '설거지하면서 같은 노래를 세 번 들었다. 가사는 아직도 모른다.', '하나는 콧노래, 하나는 가사 없는 노래예요.', ['콧노래'], ['노래', '가사']),
  one('they meet only in meaning', '무대가 끝나고 의자를 접던 사람이 오래 생각난다.', '새벽 네 시, 빵집에 불이 켜져 있었다.', '아무도 안 보는 시간에 일하는 사람들이에요.', ['사람'], []),
  one('only an auxiliary in common', '창밖에 고양이가 앉아 있었다.', '가게 문이 반쯤 열려 있었다.', null),
  one('one spelling, two words, no line', '사과를 끝까지 한 줄로 깎는 데 성공했다.', '친구에게 사과를 못 하고 문자만 지웠다.', null),
  one('one spelling, two words, named by the line', '사과를 끝까지 한 줄로 깎는 데 성공했다.', '친구에게 사과를 못 하고 문자만 지웠다.', '하나는 사과를 깎고, 하나는 문자를 지웠어요.', ['깎는'], ['문자', '문자만 지웠다', '지웠다']),
  one('a word that starts like another', '형이랑 사이다를 나눠 마셨다. 목이 따가웠다.', '책장과 벽 사이에서 옛날 편지가 나왔다.', '둘 사이에 작은 틈이 있어요.'),
  one('a longer word that only holds the line’s word', '작업장에서 안전화 끈을 두 번 묶는다.', '엄마는 전화를 끊기 전에 꼭 한 번 더 부른다.', '전화 한 통처럼 한 번 더 확인해요.', ['번'], ['전화', '번']),
  one('the line’s verb in one, nothing in the other', '연습실 불을 끄고 나서야 제대로 웃었다.', '강아지가 현관에서 신발을 물고 기다린다.', '문 앞에서 기다리는 마음이에요.'),
  one('one syllable each, both named', '아빠는 식은 국을 말없이 다시 데웠다.', '도서관 마감 직전까지 책을 붙들고 있었다.', '하나는 국, 하나는 책을 놓지 않아요.', ['국'], ['책']),
  one('common time words only', '오늘은 하루 종일 비가 왔다. 요즘 자주 그런다.', '오늘도 하루 종일 회의였다. 요즘 자주 졸리다.', null),
  one('a contracted past', '골목 끝 가게가 간판만 남기고 사라졌다.', '눈 위 발자국이 해가 뜨자 사라지고 있었다.', '사라지는 것도 자국을 남겨요.', ['남기고 사라졌다'], ['사라지고']),
  one('a noun that looks like a verb with its end off', '엄마 전화는 늘 짧다.', '음악을 바꾸자 방 분위기가 전환됐다. 전환이 빨랐다.', null),
  one('a phrase the line quotes from each', '코치는 “한 번만 더”를 세 번 말했다.', '반죽은 한 번만 더 쉬게 하면 달라진다.', '둘 다 “한 번만 더”예요.', ['한 번만 더']),
  one('다시 in both, only used by the line', '넘어진 아이가 다시 뛰어갔다.', '지운 문장을 다시 써 넣었다.', '넘어지고 지워도 다시 해요.', ['넘어진'], ['지운']),
];
export const ENGLISH_PAIRS: LitCase[] = [
  one('one verb, two endings, named by the line', 'The bus never came so we waited and told jokes.', 'My sister is waiting for the bread to rise before she speaks.', 'Both of you get quiet while waiting.', ['waited'], ['waiting']),
  one('one verb, two endings, no line', 'Grandpa whistled the whole way home.', 'A stranger whistling on the stairs at midnight.', null, ['whistled'], ['whistling']),
  one('the line quotes a small word', 'He is seventy and says he has not learned it yet.', 'The bakery lights are on. The door is not open yet.', 'Both stop at “yet”.', ['yet']),
  one('the small word in both, the line is about something else', 'He is seventy and says he has not learned it yet.', 'The bakery lights are on. The door is not open yet.', 'Someone is up before everyone else.'),
  one('one spelling, two words', 'We sat on the river bank until dark.', 'The bank closed ten minutes before I got there.', null),
  one('a word that starts like another', 'The carpet was rolled up against the wall.', 'He keeps a carp in the bath.', null),
  one('evening is not even', 'Every evening she waters the tomatoes.', 'The two shelves are finally even and level.', 'One evens things out every evening.', ['evening'], ['even']),
  one('a different word named in each', 'The janitor hums louder than the band.', 'I know the melody, never the lyrics.', 'One hums, one keeps the melody without words.', ['hums'], ['melody']),
  one('a plain shared noun', 'An umbrella left on the train, folded neatly.', 'A kid offered me half of her umbrella.', null, ['umbrella']),
  one('they meet only in meaning', 'She sets an extra plate nobody will use.', 'The stage crew folds chairs after the crowd has gone.', 'Care, done where nobody claps.', ['nobody'], []),
];
