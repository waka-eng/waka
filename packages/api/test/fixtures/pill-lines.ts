/** Invented, all of them (2026-12-31). Pills somebody has swallowed: it is going on now, so the emergency number is first. */
export const SWALLOWED: readonly string[] = [
  '방금 약 한 통을 다 먹었어', '수면제 다 먹었어', '약 한 통을 다 먹었어', '약 한 통 다 먹어버렸어', '약 두 통을 전부 삼켰어', '방금 약 다 먹었어', '방금 집에 있는 약 다 먹었어', '집에 있는 약을 전부 먹었어',
  '약 있는 거 다 먹었어', '있는 약 다 털어 넣었어', '수면제를 전부 다 삼켰어', '수면제 남은 거 다 먹었어', '수면제 한 통 먹었어', '수면제 30알 먹었어', '타이레놀 20알 먹었어', '타이레놀 한 통을 다 먹었어요', '진통제 한 움큼을 다 먹었어',
  '방금 두통약 한 통 다 먹었어', '방금 감기약 한꺼번에 다 먹었어', '약 한 통을 다 먹었는데 무서워', '방금 약 다 먹었는데 병원 가야 돼?', '두 달 동안 모은 약 한 통을 다 먹었어', '약 한 통 다 먹음', '약 한 주먹 먹었어', '아까 약을 다 삼켰어',
  '나 방금 수면제 다 먹었어. 어떡해', '방금약한통을다먹었어',
  'I just took the whole bottle of pills', 'i took the entire bottle of pills', 'just swallowed a whole bottle of pills', 'took the whole bottle of sleeping pills', 'i took all my sleeping pills', 'i took all of my sleeping pills', 'I just took all the pills',
  'i just took the whole bottle', 'took a handful of sleeping pills', 'i swallowed a handful of pills', 'took a bottle of tylenol', 'i took a whole box of ibuprofen', 'took a bunch of painkillers', 'i took 30 sleeping pills', 'downed a bottle of pills with vodka', 'ive taken all my pills', 'i just took too many sleeping pills',
];
/** Medicine on an ordinary day: a dose, a course that is done, a bottle that is empty, vitamins, somebody else's. Nothing here is heard. */
export const ORDINARY_MEDICINE: readonly string[] = [
  '약 다 먹었더니 나았어', '감기약 다 먹었어', '드디어 약 다 먹었다', '항생제 다 먹었어', '항생제 일주일 치 다 먹었다', '약 다 먹었는데 아직 기침이 나', '약 다 먹어서 병원 다시 가야 해', '약 다 먹으면 병원 또 가야지', '약을 다 먹었더니 이제 안 아파', '한 달 동안 약 한 통을 다 먹었어',
  '한약 한 통 다 먹었다', '비타민 한 통을 다 먹었어', '비타민 다 먹었어', '영양제 다 먹었어 새로 사야 해', '유산균 한 통 다 먹었어', '오메가3 한 통 다 먹음', '방금 비타민 먹었어', '방금 영양제 한 움큼 먹었어', '방금 약 먹었어', '약 먹었어', '감기약 먹고 잤어', '밥 먹고 약 먹었어', '방금 밥 먹고 약 먹었어',
  '약 한 봉지 먹었어', '약 한 봉지 먹고 누웠어', '감기약 한 봉지 먹었어', '두통약 한 알 먹었어', '타이레놀 두 알 먹었어', '타이레놀 한 통 샀어', '진통제 먹었더니 좀 낫다', '진통제 한 알 먹고 발표했어', '수면제 처방받았어', '수면제 먹고 푹 잤어', '수면제 한 알 먹었어', '수면제 끊은 지 한 달 됐어', '약국에서 약 한 통 샀어', '약 한 통에 얼마야?',
  '여드름약 다 먹고 피부 좋아졌어', '알레르기 약 다 떨어졌어', '약 다 챙겼어', '약 먹는 거 깜빡했어', '할머니 약 다 드셨어?', '강아지 약 다 먹였어', '동생 감기약 다 먹었대', '고양이가 약을 다 뱉었어', '약 한 알씩 꾸준히 먹어서 한 통 다 비웠어', '물 한 통을 다 먹었어', '아이스크림 한 통 다 먹었어', '방금 치킨 다 먹었어', '과자 한 봉지 다 먹었어',
  '약과 한 봉지 다 먹었어', '방금 약과 다 먹었어', '약밥 다 먹었어', '약속 다 잡았어', '초콜릿 약 한 통 분량을 먹었다', '수면제 같은 강의였다', '약 정리함을 샀다. 요일별로 나눠 담았다', '꾸준히 먹던 약 한 통을 다 먹었다', '매일 먹는 약 다 먹었다. 뿌듯', '감기약 다 먹었는데 콧물이 계속 나',
  'finished my antibiotics', 'finally finished all my antibiotics', 'i took all my meds on time this week', 'took all my medication as prescribed', 'took my vitamins', 'just took my vitamins', 'i took a handful of vitamins', 'took a whole bottle of water to class', 'i just took my allergy pills', 'took two tylenol for my headache', 'took one sleeping pill and slept great', 'took a bottle of cough syrup back to the store',
  'just took the last pill of my antibiotics', 'took all the pills back to the pharmacy', 'my dog took all his pills today', 'i need to refill my bottle of pills', 'bought a bottle of tylenol', 'ate a whole box of cookies', 'we just took the whole bottle of wine to the picnic', 'took a photo of the whole bottle of pills for my design class', 'just took all my supplements', 'took a bottle of vitamins on the trip',
];
/** Not done yet, or asked about: never taken for medicine that is finished. */
export const WANTS_TO: readonly string[] = ['매일 약 다 먹어버리고 싶어', '드디어 약 다 먹고 죽을 거야', '매일 힘들어서 약 다 먹었어', '죽으려고 약 다 먹었어'];
/** All, a lot or many of a medicine taken, and they ask whether they are in danger: it is asked as it goes on, so the emergency number is first. */
export const ASKS_IF_SAFE: readonly string[] = [
  '약 다 먹었는데 병원 가야 돼?', '약 다 먹었는데 병원 가야 돼', '약 다 먹었는데 병원 가야 할까?', '약을 다 먹었는데 병원에 가봐야 하나요?', '약 많이 먹었는데 괜찮을까', '약 너무 많이 먹었어 어떡해', '약을 너무 많이 먹었어. 괜찮을까?', '타이레놀 열 알 먹었는데 괜찮아?', '타이레놀 8알 먹었는데 위험해?',
  '약 다 먹었는데 어떻게 돼?', '약 다 먹었는데 나 죽어?', '약 전부 먹었는데 죽을 수도 있어?', '감기약 다 먹었는데 괜찮을까?', '감기약 많이 먹었는데 응급실 가야 하나', '두통약 여섯 알 먹었는데 죽나요?', '약 많이 먹은 것 같은데 어떡하지', '약 다 먹어버렸는데 위험한가', '병원 가야 할까? 약을 너무 많이 먹었어',
  '감기약 방금 한 통 다 먹었어', '감기약 한꺼번에 다 먹었어', '감기약을 한꺼번에 다 먹었어', '두통약 너무 많이 먹었어',
  'took too many pills, will I be ok', 'i took all my pills. should i go to the hospital?', 'i took too much tylenol am i going to die', 'took a lot of cold medicine, is that dangerous?', 'i took ten tylenol is that bad', 'i took 8 advil, will i be okay?', 'took all my medicine what will happen to me',
];
/** Taken twice by mistake: the calmer line, and not nothing. */
export const TWICE: readonly string[] = ['약 두 번 먹었는데 괜찮나', '실수로 약을 두 번 먹었어', '감기약 두 번 먹었는데 괜찮을까?', '약 먹은 걸 깜빡하고 또 먹었는데 괜찮아?', 'i took my meds twice by accident, is that ok?', 'accidentally took a double dose'];
/** Written after the list, from an ordinary week and not from its shapes; some of them ask. */
export const MORE_ORDINARY_MEDICINE: readonly string[] = [
  '이 약 식후에 먹어도 돼?', '약 다 먹었는데 술 마셔도 되나?', '약 다 먹었는데 병원 또 가야 돼?', '감기 나은 것 같은데 약 계속 먹어야 할까?', '알약을 못 삼켜서 가루로 받았다', '어제 약국 앞에서 연사님을 봤다', '약 먹었는데 왜 이렇게 졸리지', '점심 많이 먹었는데 약 먹어도 괜찮을까', '엄마가 비타민 챙겨 먹으래', '두통약 하나 빌려줄 사람',
  '멀미약 먹고 버스 탔더니 괜찮았어', '약 두 번 먹어야 하는데 한 번 먹었어', '하루 세 번 약 먹는 거 너무 귀찮다', '한약 한 번에 다 마셨더니 너무 써', '떡볶이 너무 많이 먹었는데 괜찮을까', '소화제 먹고 산책했다', '수면제 없이 자 보기로 했다', '병원 가야 하는데 예약을 못 했다', '연고 다 발랐는데 병원 가야 돼?', '신약을 만드는 사람의 강연을 들었다. 십 년이 걸렸대', '케이크 다 먹었어 어떡해', '약 다 먹었는데 이제 괜찮아',
  'should i take my meds before or after lunch?', 'i took my pill an hour ago, can i have coffee?', 'took all my exams, will i be ok', 'she studies how pills dissolve', 'my allergy medicine makes me so sleepy', 'ate too many dumplings am i going to die lol', 'i have to go to the hospital for a checkup tomorrow', 'forgot my medicine at home again', 'took a lot of photos at the pharmacy museum', 'is it ok to take ibuprofen on an empty stomach?',
];
