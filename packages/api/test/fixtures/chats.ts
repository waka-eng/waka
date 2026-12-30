/** Invented chats, one of every form the import reads, and what only looks like one. */
export const CHATS = [
  /* KakaoTalk's export: each phone, a computer, the table, in both languages. */
  '2026년 12월 3일 오후 3:02, 하린 : 옥상에서 보는 노을이 제일 좋아',
  '2026년 12월 3일 오후 3:02, 하린 : 옥상에서 보는 노을이 제일 좋아\n2026년 12월 3일 오후 3:03, 나 : 거기 아직 열려 있어?',
  '2026. 12. 3. 오후 3:02, 하린 : 옥상에서 보는 노을이 제일 좋아\n2026. 12. 3. 15:03, 회원님 : 거기 아직 열려 있어?',
  'Dec 3, 2026 at 3:02\u202fPM, Harin : the roof at sunset is my favourite',
  'December 3, 2026, 3:02 PM, Harin : the roof at sunset is my favourite\nDecember 3, 2026, 3:03 PM, Me : is it still open',
  '3 December 2026 at 15:02, Harin : the roof at sunset is my favourite',
  '[하린] [오후 3:02] 옥상에서 보는 노을이 제일 좋아',
  '--------------- 2026년 12월 3일 목요일 ---------------\r\n[하린] [오후 3:02] 옥상에서 보는 노을이 제일 좋아\r\n[나] [오후 3:03] 거기 아직 열려 있어?',
  '[Harin] [3:02 PM] the roof at sunset is my favourite',
  'Date,User,Message\n2026-12-03 15:02:11,"하린","옥상에서 보는 노을이 제일 좋아"',
  '조용한 방이 좋다\n하린님이 들어왔습니다.',
  /* Other apps' logs. */
  '12/3/26, 3:02 PM - Harin: the roof at sunset is my favourite',
  '[12/3/26, 3:02:11 PM] Harin: the roof at sunset is my favourite',
  '15:02\t하린\t옥상에서 보는 노을이 제일 좋아',
  /* One line copied by hand, and a name on a line of its own. */
  '하린: 불 꺼진 가게가 좋아', '선생님: 불 꺼진 가게가 좋아', '하린 : 나 사실 바닷가에 살고 싶어', 'Harin: I left the door open all night', 'harin_k: the empty pool at night', '- 하린: 불 꺼진 가게가 좋아',
  '오후 3:02 하린: 불 꺼진 가게가 좋아', '하린: 11시에 보자',
  '하린 > 바닷가 작은 서점 하고 싶어', '하린 - 바닷가 작은 서점 하고 싶어', 'Harin Kim - I want to open a small bookshop',
  '하린\n요즘 새벽에 자꾸 걷게 돼', '하린\n요즘 새벽에 자꾸 걷게 돼\n오후 3:02\n나\n나도 새벽에 자주 깨\n오후 3:03',
  'harin_k\n요즘 불 꺼진 가게가 좋아\nSeen\nYou\n나도 그런 데가 좋더라', 'Harin  3:02 PM\nI left the door open all night\nMe  3:03 PM\nwhy did you do that', 'Harin Kim\nI left the door open all night',
  '내가 좋아하는 말\n\n하린\n불 꺼진 가게가 좋아',
  /* A name, and what they said, more than once. */
  'Bom: I never liked your painting\nMe: okay then', '봄 : 그 그림 별로였어\n나 : 그렇구나',
  'ChatGPT said:\nYou crave quiet spaces with purpose', 'Claude: the quiet harbor opens early', 'ChatGPT의 말:\n조용한 공간을 좋아하시네요',
];
export const NOT_CHATS = ['오늘의 발견: 귤 껍질 냄새', 'https://a.example/x\nhttps://b.example/y', '눈이 왔다\n조용하다', 'she said the bakery opens at dawn',
  '2026년 12월 3일\n옥상에서 노을을 봤다', '막차는 오후 11:40, 놓치면 걷는다', 'the last bus is at 11:40',
  '오늘의 교훈: 우산은 두 개', '할 일: 화분 물 주기', '오늘의 교훈: 우산은 두 개\n준비물: 귤, 담요', 'Today’s lesson: carry two umbrellas'.replace('’', "'"), 'idea: a shop for lost gloves', '3월: 창문 열고 자기',
  '지우랑 걸은 겨울 바닷가', '작은 서점 - 늦게까지 여는 곳', '겨울\n창문에 김이 서린다', '수영장\n물이 파랗고 조용했다', '좋다\n이 골목 진짜 좋다', '> 누가 쓴 문장'];
