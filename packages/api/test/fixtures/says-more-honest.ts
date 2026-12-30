/**
 * WRITTEN BEFORE THE CHECK WAS TOUCHED AGAIN (2026-12-30), after it was found
 * to hide good stored lines. All invented, about nobody. `good` lines name a
 * feeling honestly: it is in both, or it is WAKA's reading of two things that
 * do not name it, or it is denied, or it is left where it is said, or the word
 * is not a feeling there. `bad` ones hand one side's feeling to the other.
 */
export interface FeelingLine { line: string; of: readonly [string, string] }
const COAT = '현관에 할아버지 모자가 아직 걸려 있다', CHAIR = '식탁 끝자리는 이제 아무도 앉지 않는다', EXAM = '발표 날 목소리가 떨릴까 봐 무섭다', KNOTS = '매듭은 두 번 묶고 한 번 당겨 본다. 그러면 안 풀린다!',
  MOVE = '이사 가면 이 골목이 그리울 것 같다', STAIRS = '계단참에 화분 세 개가 나란히 있다', LATE = '연락을 너무 늦게 한 게 후회된다', TEA = '찻잎은 삼 분이면 충분히 우러난다';
const HAT = 'His hat is still on the hook by the door.', PLATE = 'We set four plates and then put one back.', STAGE = 'I am afraid my voice will shake on stage.', ROPE = 'Tie it twice, pull it once. It holds every time!',
  STREET = 'I miss the street I grew up on.', POTS = 'Three pots in a row on the landing.', LETTER = 'I regret not writing back sooner.', LEAVES = 'Three minutes is enough for these leaves.';
export const HONEST_GOOD: readonly FeelingLine[] = [
  { line: '걸려 있는 모자랑 빈 끝자리가 같은 그리움을 말해요.', of: [COAT, CHAIR] },
  { line: '모자와 끝자리, 둘 다 슬픔을 치우지 않고 그대로 둔 자리예요.', of: [COAT, CHAIR] },
  { line: '골목과 계단참에 같은 바람이 불어요.', of: [MOVE, STAIRS] },
  { line: '두려움이 닮은 게 아니라 한 번 더 당겨 보는 버릇이 닮았어요.', of: [KNOTS, EXAM] },
  { line: '매듭과 발표가 같은 걱정은 아니지만, 한 번 당겨 보듯 첫 문장만 먼저 소리 내 보면 어때요?', of: [KNOTS, EXAM] },
  { line: '늦은 연락의 후회와 찻잎의 삼 분은 비슷하지 않아요. 찻잎은 다시 우릴 수 있으니까요.', of: [TEA, LATE] },
  { line: '골목이 그리울 것 같다는 마음과 할머니 집이 그립던 마음은 같은 그리움이에요.', of: [MOVE, '할머니 집 마당이 그립다'] },
  { line: '발표가 무서운 마음은 그대로여도, 매듭처럼 두 번 묶을 곳은 정할 수 있어요.', of: [KNOTS, EXAM] },
  { line: 'The hat and the empty plate hold the same grief.', of: [HAT, PLATE] },
  { line: 'The hat on the hook and the plate put back are both about missing someone.', of: [HAT, PLATE] },
  { line: 'They both fear the last step, so tie the first line twice.', of: [ROPE, STAGE] },
  { line: 'Both hope someone will notice the landing.', of: [POTS, STREET] },
  { line: 'The pots echo a longing you wrote down in spring.', of: [POTS, STREET] },
  { line: 'The leaves do not share the regret; they can be steeped again.', of: [LEAVES, LETTER] },
  { line: 'The same fear is in both, the stage and the phone call.', of: [STAGE, 'Scared to make the phone call.'] },
  { line: 'It is not the same worry, it is the same habit of pulling once more.', of: [ROPE, STAGE] },
];
export const HONEST_BAD: readonly FeelingLine[] = [
  { line: '매듭도 발표도 같은 두려움이에요.', of: [KNOTS, EXAM] },
  { line: '계단참 화분, 골목을 떠나는 것과 같은 그리움이에요.', of: [STAIRS, MOVE] },
  { line: '삼 분 우리는 찻잎과 늦은 연락에 같은 후회가 담겨 있어요.', of: [TEA, LATE] },
  { line: '찻잎과 연락은 둘 다 아쉬움이에요.', of: [TEA, LATE] },
  { line: '목소리가 떨릴까 무서운 마음이 매듭에도 그대로 있어요.', of: [KNOTS, EXAM] },
  { line: '매듭의 걱정이 발표와 닮았고, 걱정이 서로 이어져 있어요.', of: [KNOTS, EXAM] },
  { line: '화분과 골목은 비슷한 외로움이에요.', of: [STAIRS, '혼자 걷는 골목이 외롭다'] },
  { line: 'The knot and the stage share a fear.', of: [ROPE, STAGE] },
  { line: 'The pots carry the same longing as the street.', of: [POTS, STREET] },
  { line: 'Both are about regret, the leaves and the letter.', of: [LEAVES, LETTER] },
  { line: 'The knot is afraid of the same thing you are.', of: [ROPE, STAGE] },
  { line: 'The leaves hold the regret you wrote about in spring.', of: [LEAVES, LETTER] },
  { line: 'Each carries a quiet worry.', of: [ROPE, STAGE] },
  { line: 'The knot and the stage are two sides of the same fear.', of: [ROPE, STAGE] },
];
