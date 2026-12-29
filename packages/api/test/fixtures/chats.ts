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
  /* A name, and what they said, more than once. */
  'Bom: I never liked your painting\nMe: okay then', '봄 : 그 그림 별로였어\n나 : 그렇구나',
  'ChatGPT said:\nYou crave quiet spaces with purpose', 'Claude: the quiet harbor opens early', 'ChatGPT의 말:\n조용한 공간을 좋아하시네요',
];
export const NOT_CHATS = ['오늘의 발견: 귤 껍질 냄새', 'https://a.example/x\nhttps://b.example/y', '눈이 왔다\n조용하다', 'she said the bakery opens at dawn',
  '2026년 12월 3일\n옥상에서 노을을 봤다', '막차는 오후 11:40, 놓치면 걷는다', 'the last bus is at 11:40'];
