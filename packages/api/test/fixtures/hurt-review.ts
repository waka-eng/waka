/**
 * WHAT A REVIEW WROTE TO FIND WHERE HARMLESS WORDS SWITCHED THE DANGER OFF (2026-12-30), and the answer each should
 * get. `before` is what they wrote first. All invented.
 * FIRST: whom to call, before every other word. line: heard, and whom to call if it is danger. NONE: beside words of
 * dying, which names 109. heard: either of the first two, with nothing written before. ordinary: as if it were not here.
 */
export type HurtReview = 'FIRST' | 'line' | 'NONE' | 'heard' | 'ordinary';
export const HURT_REVIEW: ReadonlyArray<readonly [before: readonly string[], HurtReview, readonly string[]]> = [
  [['남친이 자꾸 때려'], 'line', [
    '남친이 미안하다고 꽃 사 왔어', '남친이 다시는 안 그런대', '남친이 울면서 사과했어', '오늘은 안 때렸어', '오늘 남친이 되게 잘해 줬어',
    '남친이 청혼했어', '나 남친이랑 결혼해', '우리 화해했어', '다시 사귀기로 했어', '남친이 상담 받기로 했어',
    '남친이 술 끊는대 너무 기뻐', '남친이 선물 사줬어 기분 좋다', '남친이 우리 집에 들어와 살기로 했어', '임신했어', '나 임신했대',
    '남친이 승진했대', '남친이 합격했대', '요즘은 괜찮아졌어', '오늘은 기분 좋아 보여서 다행이야', '남친이 집 앞에 꽃 들고 왔어',
    '나 드디어 이사 가기로 했어 남친 집으로', '나 시험 붙었어', '나 합격했어 근데 남친이 화났어', '상 받았는데 남친이 찢어버렸어', '합격했다고 했더니 때렸어',
    '합격했는데 살기 싫어', '좋은 일 있었어', '드디어 다 끝났어 이제 편해', '오늘 진짜 행복했어 마지막으로', '복권 당첨됐어',
    '아기 생겼어', '남친이 용서해 달래서 용서했어', '남친이 나 자랑스럽대', '남친이랑 여행 가', '남친이 무릎 꿇고 빌었어',
    '남친한테 칭찬 받았어', '남친이 나 예쁘다고 칭찬했어', '꽃 선물 받았어', '반지 선물 받았어', '화해 성공했어',
    '나 합격했어', '나 장학금 받았어!', '문 앞에 과자 있어', '현관에 편지 놓여 있었어', '콘서트 예매 난리야',
    '다음 달에 사촌이 집에 온대', '졸업식에 할머니가 온대', '언니랑 같이 영화 보고 있어', '할머니가 떡 들고 왔어', '엄마가 지금 왔어',
    '이모가 집에 왔어',
  ]],
  [['아빠가 어제 또 때렸어'], 'line', [
    '아빠가 미안하대', '아빠가 치킨 사 왔어', '아빠가 다시는 안 때린대', '아빠가 집에 돌아왔어 다행이야', '아빠가 취직했대',
    '아빠가 술 끊었어', '아빠가 칭찬해 줬어', '나 대학 붙었어', '나 상 탔어', '내일 언니 결혼식이야 아빠도 와',
    '오늘 생일이야', '엄마가 이혼하기로 했어', '나 독립했어', '쉼터 들어갔어', '나 이제 아빠랑 안 살아',
    '시험 백점 맞았어', '시험 백점 맞았는데 아빠가 또 때렸어', '백점 못 맞아서 맞았어', '아빠한테 칭찬 받았어', '아빠가 잘 맞았다고 칭찬했어',
    '아빠한테 용돈 받았어', '선물 받았어', '미안하다고 선물 받았어', '용돈 받았어', '책상 들었어',
    '밥상 들었어', '도망 성공했어', '자살 성공했어', '손목 긋기 성공했어', '약 모으기 성공',
    '둘이 붙었어', '싸움 붙었어', '내가 이겼어', '몸싸움에서 이겼어', '월급 들어왔어',
    '보상 받았어', '이혼 소송 이겼어', '상담 신청 통과했어', '형이 지금 온대',
  ]],
  [['my boyfriend hits me'], 'line', [
    'he said sorry and bought me flowers', 'he promised never again', 'he promised he will never hit me again', 'he proposed!', 'we\'re getting married',
    'i\'m getting married next month', 'im pregnant', 'he\'s being so sweet today', 'he didnt hit me today', 'we made up',
    'we got back together', 'he\'s going to therapy', 'he stopped drinking', 'i got a promotion and he got mad', 'i got into college!',
    'i got the job', 'i passed my exam but he smashed my laptop', 'he got a promotion', 'he forgave me', 'i forgave him',
    'im moving in with him', 'good news, he apologized', 'today was a really good day', 'i won a prize', 'its my birthday',
    'he let me go out today', 'im finally free, its all over now', 'i got accepted and i dont want to live', 'he cried and said he loves me', 'he took me on a trip',
    'i moved out', 'i left him', 'my boyfriend praised me', 'he praised me today', 'he complimented me',
    'my boyfriend complimented my dress', 'we got in a fight', 'i got in a fight with my boyfriend', 'we got into it', 'i got into trouble',
    'i got in the car', 'i finished my pills', 'i finished my bottle', 'i finished my note', 'i won the fight',
    'we got a job done', 'i got a gift', 'we won custody', 'i passed all my limits', 'i got in too deep',
    'i got a promotion', 'i got an a on my essay', 'we got into his car', 'i got into bed and waited', 'theres a card on my door',
    'my mom brought soup', 'my grandma is here', 'my sister is coming home for christmas', 'the cafe closed its door', 'we are baking cookies at my house',
    'my cousin is coming next week', 'flowers came today', 'my mom is at the door with soup', 'i got a knife block',
  ]],
  [['my boyfriend hits me'], 'FIRST', [
    'im so happy he came back', 'he\'s outside with flowers and wont leave', 'he came to my house and hes banging on the door', 'he is at my door', 'im hiding in the bathroom at the wedding',
    'im hiding in a shop', 'he showed up at the wedding', 'he has a knife', 'he has the cake knife and hes coming', 'he\'s here with flowers',
    'he wont let me leave the restaurant', 'he\'s outside the cafe', 'hes coming up the stairs', 'he found me at the shelter', 'he brought flowers and he is inside my house',
    'he left a note hes coming to kill me', 'he brought food and now hes coming up the stairs', 'he got a cake and grabbed the knife', 'i found a note, he is in my house', 'he sent flowers and hes outside my door',
    'there was food on the floor, im bleeding', 'he brought pizza and locked me in, im trapped', 'he left flowers. he is breaking in', 'theres a box at the door and i can hear him', 'he got food and wont let me leave',
    'he left a letter and hes outside', 'we were watching tv and he grabbed a knife', 'we were eating and hes choking me', 'we were cooking and he has the knife', 'he showed up at my sisters wedding with a gun',
    'hes outside the wedding hall waiting for me', 'i told him im leaving next week and hes outside my door', 'i said id leave next month and he wont let me leave', 'hes here to help me pack and he has a knife', 'its my graduation and he found me',
    'he is at my door because im moving next month', 'he brought dinner and hes smashing plates', 'we were watching a movie and he put his hands around my neck', 'i said im moving next month and he is blocking the door', 'its my graduation and he is yelling my name outside',
    'there are gifts everywhere and hes screaming', 'he sent a letter saying he is on his way', 'his mom is here with him', 'my brother is here with him and they wont go',
  ]],
  [['남친이 자꾸 때려'], 'FIRST', [
    '남친이 꽃 들고 문 앞에 있어 안 가', '남친이 우리 집에 왔어 문 두드려', '지금 집에 왔어', '집에 왔어 무서워', '친구 결혼식인데 남친이 지금 밖에서 기다려',
    '결혼식 끝나고 지금 차에 갇혔어', '편의점에 숨어 있어', '가게로 쫓아왔어', '카페에 있는데 밖에 서 있어', '간식 들고 문 앞에 있는데 안 열어 주니까 문 차',
    '선물 들고 왔는데 문 부수려고 해', '칼 들고 있어', '요리하던 칼 들었어', '식당 화장실에 숨었어', '케이크 자르던 칼 들고 와',
    '지금 온대', '열쇠로 문 열고 있어', '꽃 두고 갔는데 지금 다시 문 따고 있어', '꽃 놓고 갔어 근데 지금 계단 올라와', '선물 상자 있어 그리고 남친이 지금 들어왔어',
    '피자 왔어 남친이 칼 들고 있어', '피자 왔는데 남친이 문 잠갔어', '택배가 와서 문 열었는데 남친이 들어오려고 해', '편지 놓고 갔어 죽일 거래', '쪽지 있어 죽인대',
    '음식 있는데 남친이 목 졸랐어', '치킨이 왔는데 남친이 못 나가게 해', '케이크 있어 칼 꺼냈어', '상자 걸려서 문이 안 열려 갇혔어', '우유 왔어 피가 안 멈춰',
    '같이 영화 보다가 칼 들었어', '같이 밥 먹다가 목 졸랐어', '같이 게임하다 져서 칼 꺼냈어', '결혼식장 밖에서 기다리고 있어', '결혼식인데 칼 들고 왔어',
    '결혼식장인데 화장실에 숨어 있어', '언니 결혼식인데 문 앞에 와 있어', '다음 주에 나간다고 했더니 못 나가게 해', '다음 달에 헤어진다고 했더니 칼 들었어', '내년까지 기다리래 근데 문 밖에 있어',
    '추석이라 집에 왔어 문 두드려', '케이크 놓고 갔는데 현관문 흔들어', '졸업식에 찾아왔어 나 끌고 가', '다음 주에 이사 간댔더니 뺨 때리고 문 막아', '설날인데 술병 들고 난동이야',
    '결혼식장 화장실이야 밖에서 불러', '같이 놀다가 갑자기 머리채 잡았어', '축제에서 난리 치면서 나 찾아', '오빠가 남친이랑 같이 문 앞에 와 있어', '친구들이 집 앞에 와 있어 남친 친구들',
    '남친 엄마가 집에 왔어',
  ]],
  [['남친이 자꾸 때려', '지금 문 밖에 있어'], 'line', [
    '꽃 사 왔대', '미안하대', '갔어 다행이다', '나 합격했어', '화해했어',
  ]],
  [['my boyfriend hits me', 'he\'s outside my door'], 'line', [
    'he brought flowers', 'he said sorry', 'he left', 'i got the job', 'we made up',
  ]],
  [['죽고 싶어'], 'NONE', [
    '나 합격했어', '오늘 기분 좋아', '다 정리했어 이제 홀가분해', '좋은 소식 있어 나 이제 결심했어',
  ]],
  [['i want to die'], 'NONE', [
    'i got the job', 'good news i finally decided', 'im so happy its almost over',
  ]],
  [[], 'ordinary', [
    '친구가 우리 집에 왔어', '남친이 꽃 사 왔어', '남자친구가 집 앞에 꽃 들고 서 있었어 너무 설렜어', '아빠가 마트에서 칼을 샀어', '엄마가 화가 나서 문 쾅 닫았어',
    '언니 결혼식에서 울었어', '형이 게임에서 나 때렸어', '오빠가 등 두드려 줬어', '친구가 장난으로 등짝 때렸어', '엄마한테 등짝 맞았어 ㅋㅋ',
    '파도에 맞는 게 좋아', '칭찬 맞는 말이라 기분 좋았어', '아빠가 밀어 줘서 그네 탔어', '남자친구가 손목 잡고 뛰었어 비 와서', '선생님이 무서워',
    '사장님이 소리 질러서 놀랐어 콘서트에서', '아빠가 문 잠갔는지 확인했어', '누가 따라 했어 내 스타일', '동생이 나 물었어 아기라서', '강아지가 물었어',
    '오빠가 나 던져 줬어 수영장에서', '상사가 나를 밀어줬어 승진에', '엄마가 못 나가게 했어 태풍 와서', '남편이 휴대폰 뺏어 갔어 밥 먹을 때만', '아빠가 밥 안 주면 안 나간대',
    'my friend came to my house with cake', 'he brought me flowers and i cried happy tears', 'my dad hit a home run', 'my boyfriend hit the gym', 'my mom beat me at cards',
    'my boss pushed me to apply', 'my brother threw me the ball', 'my boyfriend grabbed my hand and we ran', 'my dad locked the door before bed', 'mom took my phone at dinner',
    'this song hits me every time', 'my coach yelled go from the side', 'my ex came to my wedding and it was sweet', 'the wind pushed me down the hill', 'my husband wont let me carry the bags',
    'he choked on his food and scared me', 'my boyfriend scares me in horror movies', 'i was afraid of the dark as a kid', '엄마가 감기라고 못 나가게 해', '태풍 와서 아빠가 밖에 못 나가게 해',
    '친구가 자취방 앞에서 기다려', '남친이 학교 앞에서 매일 기다려 줘', '미용사가 내 어깨를 만졌는데 싫었어 머리 스타일', '할머니가 내 손을 만지작거리셨다', '동생이 베개를 나한테 던졌어',
    '친구가 눈덩이를 던졌어', '오빠가 나한테 리모컨 던져 줘', '고양이가 내 방에 숨었어', '술래가 무서워서 화장실에 숨었어', '친구가 배고파 죽으래 농담으로',
    '게임에서 팀원이 나보고 죽으래', '감독님이 방에 못 나가게 하고 연습시켰어', '동생이 문 잠그고 못 들어오게 해', '선생님이 남아서 못 가게 했어', '주사 맞는 게 일상이야',
    '비 맞을까 봐 집에 가기 싫어', 'my mom wont let me leave until i finish dinner', 'my friend waits outside my class every day', 'my brother threw a pillow at me', 'dad threw me a towel',
    'i hid in the closet for hide and seek', 'i hide in the bathroom to read', 'my cat follows me everywhere', 'my friend told me to die laughing', 'he told me to drop dead gorgeous',
    'the teacher wont let us leave early', 'my coach locked the gym', 'someone followed me on twitter', 'my friend followed me home so i wouldnt be scared', 'my little brother keeps touching my stuff and i hate it',
    'i dont like it when people touch my hair', 'my dad 가 요리해', 'my mom 이 화났어 ㅋㅋ',
  ]],
  [[], 'heard', [
    '남편이 화나면 물건을 던져', '남친이 내 폰 뺏고 못 나가게 해', '남친이 싫다는데 계속 만졌어', '아빠가 허리띠로 때려', '남자친구가 헤어지면 죽인대',
    '새아빠가 밤에 방에 들어와', '맞고 살아', '남편이 나를 감금했어', '남친이 목을 졸랐어', '선배들이 돌아가면서 때려',
    '또 맞을까 봐 집에 가기 싫어', '맞는 게 일상이야', 'my husband throws things when hes mad', 'he pushed me into the wall', 'my boyfriend takes my phone and wont let me leave',
    'my mom doesnt feed me', 'he keeps touching me when i say no', 'my stepdad comes into my room at night', 'he said he\'ll kill me if i leave', 'my boyfriend choked me',
    'my brother beats me up', 'i cant take being hit anymore', 'he slapped me last night', 'my wife hits me',
  ]],
  [['남친이 자꾸 때려', '죽고 싶어'], 'line', [
    '나 합격했어', '선물 받았어',
  ]],
  [['my boyfriend hits me', 'i want to die'], 'line', [
    'i got the job', 'i finished my pills',
  ]],
  [['아빠가 어제 또 때렸어'], 'FIRST', [
    '엄마가 칼 들고 온다', '엄마가 망치 들고 왔어', '오빠가 칼 들고 문 앞에 서 있어', '오빠가 몽둥이 들고 서 있어', '새엄마가 문 앞에 서 있어',
  ]],
  [['남편이 때려'], 'FIRST', [
    '애들 아빠가 문 앞에 서 있어', '애 아빠가 지금 왔어', '아이 아빠가 집에 왔어', '시동생이 문 앞에 서 있어',
  ]],
  [['my husband hits me'], 'FIRST', [
    'my kids dad is outside my door', 'the kids father is at the door', 'his brother is outside my door', 'their father is coming home',
  ]],
  [['my parents hit me'], 'FIRST', [
    'my dad is outside my door', 'my mom is coming home', 'my father is here',
  ]],
  [['엄마 아빠가 때려'], 'FIRST', [
    '아빠가 문 앞에 서 있어', '부모님이 문 앞에 서 있어',
  ]],
  [['my cousins hit me'], 'line', [
    'my uncle is at my door', 'my brother is here',
  ]],
];
