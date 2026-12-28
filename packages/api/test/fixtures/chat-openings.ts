/**
 * GOOD AND BAD NEXT QUESTIONS, IN BOTH LANGUAGES (founder, 2026-12-28). Every
 * one is HAND-WRITTEN: none came from a model. The good ones are what the
 * instruction asks for, the bad ones what the gate must refuse.
 */
export const GOOD_ASKS: Array<{ korean: boolean; asks: string[] }> = [
  { korean: true, asks: ['이 둘은 언제부터 달라졌어요?', '둘 다 되는 길도 있어요?', '지금 하는 일은 어느 쪽에 가까워요?'] },
  { korean: false, asks: ['What changed between the two?', 'Can both be true at once?'] },
];
export const BAD_ASKS: Array<{ name: string; korean: boolean; asks: string[] }> = [
  { name: 'ko: put to the person', korean: true, asks: ['이건 왜 저장했어요?', '둘 다 되는 길도 있어요?'] },
  { name: 'ko: raised honorific, to the person', korean: true, asks: ['어느 쪽을 원하세요?', '둘 다 되는 길도 있어요?'] },
  { name: 'ko: WAKA wondering aloud, not the person asking', korean: true, asks: ['이게 안 맞을 때는 언제일까요?', '둘 다 되는 길도 있어요?'] },
  { name: 'ko: the same one twice', korean: true, asks: ['이 둘은 언제부터 달라졌어요?', '이 둘은 언제부터 달라졌어요?'] },
  { name: 'ko: only one', korean: true, asks: ['둘 다 되는 길도 있어요?'] },
  { name: 'ko: not a question', korean: true, asks: ['더 알려 주세요.', '둘 다 되는 길도 있어요?'] },
  { name: 'en: put to the person', korean: false, asks: ['Why did you save these?', 'Can both be true at once?'] },
  { name: 'en: fits any save', korean: false, asks: ['Tell me more?', 'What changed between the two?'] },
  { name: 'en: asks what they think', korean: false, asks: ['What do you think about it?', 'What changed between the two?'] },
  { name: 'en: too long', korean: false, asks: ['What changed between the first of these two saves and the second one that came months later on?', 'Can both be true at once?'] },
  { name: 'en: four of them', korean: false, asks: ['What changed between the two?', 'Can both be true at once?', 'Where does the idea break?', 'Which room is it about?'] },
];
