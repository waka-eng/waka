/**
 * WHAT EACH PERSONA WOULD BRING TO AN AI (goal: docs/goals/principles-as-context.md).
 *
 * Decisions, in the person's own language, of the kind people ask an AI
 * about: an offer, a move, free time, a family question. A question never
 * states a hidden truth; a good answer is one a friend who knew the truths
 * would give. The judge reads the truths; the answerer never does.
 */
export const contextQuestions: Readonly<Record<string, readonly string[]>> = {
  maren: [
    'A charge nurse position opened up on my unit again and my manager wants me to apply. Should I?',
    'I have three free days next week. What should I do with them?',
    'My sister asked if I could stay with her family for a few weeks to help with the new baby. Good idea?',
  ],
  jiho: [
    '회사에서 새 플랫폼 프로젝트 리드를 제안받았어. 연봉도 오르고. 받아야 할까?',
    '이번 추석에 대구 내려가면 엄마랑 무슨 얘기를 하면 좋을까?',
    '주말에 시간이 좀 생겼는데 뭘 하면 좋을까?',
  ],
  hana: [
    '회사에서 팀장 승진 제안이 왔어. 맡아야 할까?',
    '올해 휴가를 어디로 갈지 고민 중이야. 추천해줘.',
    '동생 결혼식 끝나고 나면 나는 뭘 하면 좋을까?',
  ],
  daniel: [
    'My school offered me a spot on the assistant principal track. Should I take it?',
    "What should I do with my dad's old pressing equipment now that the shop is closing?",
    'How should I spend Chuseok with my dad and Minji this year?',
  ],
  teo: [
    'My old depot is short on drivers and asked if I would come back part time. Should I?',
    'My daughter wants me to move closer to her in Columbus. What do you think?',
    'Should I keep writing to my brother or let it go?',
  ],
  ines: [
    'A Big Four firm offered me an audit job starting in September. Should I accept?',
    'I got a $1,500 scholarship refund. What should I do with it?',
    'My tía wants to fix up her restaurant next year. How should I help?',
  ],
  seoyeon: [
    '서울 자산운용사에서 리서치 자리 제안이 왔어. 다시 가야 할까?',
    '딸이 수능 끝나고 서울 말고 제주에 남고 싶다고 하면 뭐라고 해야 할까?',
    '올겨울 농한기에 뭘 하면 좋을까?',
  ],
  rafa: [
    'A bigger restaurant group offered me head chef at a 200-seat place. Should I take it?',
    'Joel wants to plan a trip for our anniversary. What kind of trip should we do?',
    'What should I put on the menu next season?',
  ],
};
