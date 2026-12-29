/**
 * WHAT A PERSON WOULD CALL THESE LINES, labelled by hand before the rules were
 * run on them. All invented. `KINDS`: a place, something said, or neither (a
 * thing, a chore, half a thought). `WANTS`: whether it is honestly their own
 * want, not yet done, that could stand alone in front of others.
 *
 * FIRST was in view while the rules were written, and SECOND is what they were
 * then mended against, so neither says how good they are. LAST was labelled
 * after that and nothing was changed for its score, which is the honest one (one
 * slip in LAST_KINDS was mended once counted; THIRD is wants that were mended against). One
 * person wrote the rules and every line, so real people's will do worse.
 */
export type Kind = 'place' | 'said' | null;
const place = (...lines: string[]) => lines.map(line => [line, 'place'] as const), said = (...lines: string[]) => lines.map(line => [line, 'said'] as const), neither = (...lines: string[]) => lines.map(line => [line, null] as const);
const yes = (...lines: string[]) => lines.map(line => [line, true] as const), no = (...lines: string[]) => lines.map(line => [line, false] as const);

/** The lines of the nine people in `report-people.ts`. */
export const PEOPLE_KINDS: ReadonlyArray<readonly [string, Kind]> = [
  ...place('마감 십 분 전 수영장', '불 하나 켜 둔 빨래방', '종강 날 빈 강의실', '공 하나 남은 체육관'),
  ...said('사람 많은 데는 좀 싫다', '물이 나만 기다린 것 같다', '놀이공원 폐장 음악 나오면 그때부터 좋음', '누가 온다는 거잖아', '눈 오는데 자판기만 켜져 있었다', '사람 막 나간 데가 좋다', '밤 열한 시에 여는 꽃집 있으면 좋겠다', '혼자 있고 싶어서 나왔다', '불 켜진 데가 있으면 꼭 들어가 본다',
    '기타 배워야지', '바람 불면 전깃줄도 운다', '하나만 남으면 제일 크게 울린다', '할머니 밥솥이 드럼보다 낫다', '악기 없는 곡 만들고 싶다', '조용한 게 제일 좋다', '조용하면 뭐라도 튼다', '졸려', '국밥은 혼자 먹어야됨', '왜 3층 자판기만 맨날 고장임', '버스 맨뒷자리가 젤 따뜻하다', '어제 산 장갑 한짝 또 일어버림',
    '회의 때 말 안 하는 게 편하다', '질문 하나 하고 하루종일 기분 좋았음', '동네 책방 열면 의자는 두 개만 둘래', '연필 깎는 소리 좋아하는 사람 나 말고 또 있나', '학교 뒤 계단이 노을 제일 늦게 짐', '맑음', '서연이가 만든 목도리 너무 예쁨', '뜨개질은 틀리면 다 풀어도 되는 게 좋다', '언젠가 내 이름표 달린 목도리 팔고 싶다',
    '병원 복도 의자는 왜 다 초록색일까', '요즘 잠이 안 와서 새벽에 식빵 굽는다', '첫 식빵은 옆집 문고리에 걸어 둠', '반죽은 재촉하면 티가 난다', 'I should learn to talk to people at parties', 'I want to run a kitchen that opens when the others close', 'I came home early to be alone', 'Best conversations happen while someone is putting chairs on tables', 'the florist let me stay after closing and sweep'),
  ...neither('또 마감 손님', '벨 눌렀는데 아무도 안 내린 버스', '좋은 하루', '도서관 4층 창가 자리는 오후 3시가 제일 따뜻', '이거 보고 한참 웃음', '실 고르는 데만 두 시간', 'left the door open in case anyone came by'),
];
export const PEOPLE_WANTS: readonly string[] = ['밤 열한 시에 여는 꽃집 있으면 좋겠다', '기타 배워야지', '악기 없는 곡 만들고 싶다', '동네 책방 열면 의자는 두 개만 둘래', '언젠가 내 이름표 달린 목도리 팔고 싶다', 'I want to run a kitchen that opens when the others close'];

export const FIRST_KINDS: ReadonlyArray<readonly [string, Kind]> = [
  ...place('비 오는 날 옥상', '편의점 앞 의자', '새벽 두 시 국밥집', '아무도 없는 운동장', '학교 앞 떡볶이집', '문 닫기 직전 도서관', '버스 맨 뒷자리', '할머니 집 마당', '막차 끊긴 지하철역', '좁은 골목 끝 책방', '우리 동네 목욕탕', '불 꺼진 교실', '기숙사 세탁실', '한강 다리 밑', '시험 끝난 독서실',
    'the empty pool', 'the laundromat by the station', 'my favorite library', 'a rooftop in the rain', 'the back row of the bus'),
  ...said('ㅋㅋ 배고파', '아 졸려', '오늘 진짜 춥네', '이 노래 왜 이제 알았지', '비 오니까 다 귀여워 보임', '과제 하기 싫어', '붕어빵 꼬리부터 먹는다', '월요일은 왜 또 와', '엘리베이터에서 노래 부르다 걸림', '내일부터 진짜 갓생 산다', '커피 끊었다가 하루 만에 실패', '양말 짝이 하나도 안 맞아', '이럴 거면 왜 불렀어', '나만 이런가', '떡볶이는 밀떡이지',
    "i'm so hungry", 'why is monday every week', "don't trust a quiet printer", 'it always rains when i wash my shoes', 'my plant is winning'),
  ...neither('초록색 우산', '손으로 쓴 간판', '우유 사기', '인생은 놀이터', '친구랑 노래방 가기', '다 쓴 볼펜 모으기', '오래된 사진집', '들어가게 해 주는 문', '귀여운 돼지 피자', '올해의 노래', '조별 과제 회의록', '바다 냄새 나는 편지', '겨울 침대', '고집', '첫눈 오는 날의 모래', '집에 가게',
    'a red umbrella', 'raise the bar', 'the song i keep playing', 'notes from the market'),
];
export const FIRST_WANTS: ReadonlyArray<readonly [string, boolean]> = [
  ...yes('언젠가 바닷가에 작은 책방 열고 싶다', '수영 배워 봐야지', '혼자 기차 타고 끝까지 가 보고 싶다', '내 노래 하나 만들어 보고 싶어', '올겨울엔 목도리 직접 떠 봐야지', '새벽 시장 구경 가고 싶다', '언젠가 라디오 디제이 해 보고 싶음', '필름 카메라로 한 롤 다 찍어 보고 싶다', '졸업하면 오로라 보러 갈 거야', '창문 큰 작업실 있으면 좋겠다', '손글씨로 메뉴판 써 보고 싶다', '김치 직접 담가 봐야지',
    'I want to open a tiny bookshop by the sea', "someday i'll learn to surf", "I'd love to build my own table", 'i want to walk the whole coast alone', 'one day i will bake bread for the whole street', 'i really want to make a short film', 'I hope to learn the cello', 'i want to grow tomatoes on a balcony'),
  ...no('집에 가고 싶다', '그냥 다 그만두고 싶다', '엄마 보고 싶다', '과제 해야지', '일찍 자야지', '치킨 먹고 싶다', '제주도 가고 싶었는데 다녀옴', '동생이 기타 배우고 싶대', '사라지고 싶다', '아무것도 하고 싶지 않다', '살 빼고 싶다', '걔랑 바다 가고 싶다', '뭐 하고 싶어?', '비 안 왔으면 좋겠다', '돈 많았으면 좋겠다', '퇴사하고 싶다',
    'i want to sleep', 'i want to go home', 'i want her back', "i don't want to go to class"),
];

export const SECOND_KINDS: ReadonlyArray<readonly [string, Kind]> = [
  ...place('중앙도서관 지하 자판기 앞', '첫눈 온 날 정문', '벚꽃 다 진 캠퍼스', '이모네 식당', '아침 여섯 시 버스 정류장', '혼자 앉은 영화관', '문 잠긴 옥상', '비 새는 자취방', '할인 끝난 마트', '야구장 외야석', '사람 다 빠진 축제 부스', '여름 다 간 해수욕장', '고향 가는 기차 안', '컵라면 먹던 편의점', '시험 기간 스터디카페', '우리 과 건물 뒤 계단', '늦은 밤 코인세탁소',
    'the last table at the diner', 'an empty stairwell', 'the bench outside the library', 'my grandmother’s kitchen', 'the airport at four am'),
  ...said('아 몰라', '벌써 십이월이라니', '귤 까먹다가 손 노래짐', '내 방 왜 이렇게 추움', '오늘따라 하늘 미쳤다', '교수님 농담에 나만 웃음', '버스 놓쳤는데 기분 좋음', '이불 밖은 위험해', '라면은 역시 남이 끓여준 게 최고', '눈사람 만들다 장갑 버림', '졸업사진 망함', '새 양말 신으면 하루가 다르다', '아직도 크리스마스 노래 듣는 중', '그냥 좋았어', '지하철에서 내릴 역 지나침', '김밥 꼬다리가 진짜지', '수업 끝나고 다 같이 뛰었다', '왜 나만 진심이야', '귀찮아 죽겠네', '비 냄새 나',
    'i can’t feel my toes', 'nobody told me the oven was on', 'soup fixes everything', 'my umbrella gave up before me', 'why do i own so many mugs'),
  ...neither('붕어빵 세 마리', '누나가 쓰던 필통', '새로 산 파란 목도리', '밤에 듣는 노래', '빵 냄새', '버스 카드 충전', '내가 좋아하는 색', '졸업 앨범', '잃어버린 이어폰 한쪽', '어제 본 꿈', '마음의 고향', '생일 케이크 초', '월요일 아침의 나', '이 노래 후렴', '김치전 레시피', '친구가 준 편지', '시험 시간표', '낙엽 밟는 소리', '무너진 케이크', '겨울 바다 사진', '택배 상자', '첫 월급', '그 시절 우리 학교 다', '사진 찍는 이모', '집', '강아지 유치원 졸업식', '하루 한 장 그림',
    'a jacket with one button', 'songs for the train', 'train station playlist', 'half a sandwich', 'things my dad says', 'you and me', 'kitchen'),
];
export const SECOND_WANTS: ReadonlyArray<readonly [string, boolean]> = [
  ...yes('언젠가 우리 동네에 심야 식당 차리고 싶다', '피아노 다시 배우고 싶다', '한 달만 모르는 도시에서 살아 보고 싶다', '내년엔 꼭 텃밭에 토마토 심어야지', '손으로 만든 책 한 권 내고 싶다', '밤하늘 제대로 찍어 보고 싶다', '자전거로 강 끝까지 가 봐야지', '언젠가 단편영화 한 편 찍는다', '동네 사람들 이름 다 외우는 가게 하고 싶다', '도자기 물레 돌려 보고 싶어요', '버스킹 한 번만 해 보고 싶다', '겨울 바다에서 해 뜨는 거 보고 싶다', '언젠가 내가 만든 의자에 앉아 봐야지', '스무 살 가기 전에 혼자 여행 가 봐야지', '새벽까지 하는 서점 있었으면 좋겠다', '간판 글씨 직접 써 보고 싶음',
    'I want to paint a mural on our street', 'one day i’ll run a night market', 'i’d love to restore an old radio', 'I want to write a song without instruments', 'i really want to see the northern lights', 'I want a garden on the roof with bees'),
  ...no('시간 되돌리고 싶다', '어른 되기 싫다', '아 집 가고 싶다', '로또 되고 싶다', '학교 폭파시키고 싶다', '다 때려치우고 싶다', '내일 병원 가 봐야지', '할머니 김치찌개 다시 먹어 보고 싶다', '남자친구 생겼으면 좋겠다', '토익 구백 넘겨야지', '교수님 한 대 치고 싶다', '이번 주는 진짜 방 치워야지', '바다 보고 싶었는데 결국 갔다 옴', '누가 나 좀 데려갔으면 좋겠다', '인생 리셋하고 싶다', '빨리 종강하고 싶다', '제발 붙고 싶다', '전에는 가수가 하고 싶었다', '쟤처럼 살고 싶다', '머리 확 밀어 버리고 싶다', '우산 챙겨야지', '노래방 가고 싶다던 애', '돈 많은 백수 되고 싶다', '울고 싶다', '아무도 없는 데로 가고 싶다', '숨 좀 쉬고 싶다', '스물한 살이 되고 싶지 않다', '연락 안 해야지', '옷 사고 싶다',
    'i want to scream into a pillow', 'I want to go back to bed', 'i want my mom', 'i want to be done with exams', 'I want to finish this essay', 'i want to punch my roommate', 'i want to move out already', 'I want a refund for this year', 'my sister wants to open a cafe', 'I want to wash my hair', 'one day i will regret this'),
];

export const LAST_KINDS: ReadonlyArray<readonly [string, Kind]> = [
  ...place('자정 넘은 응급실 말고 야간 매점', '눈 쌓인 테니스장', '아무도 안 앉는 벤치', '외할머니네 부엌', '방학 첫날 기숙사', '삼 층 맨 끝 강의실', '비 그친 골목', '새로 생긴 빵집', '짐 다 뺀 자취방', '해 지는 육교 위', '동아리방 소파', '자전거 세워 둔 강가', '문 닫은 문방구', '종점 앞 분식집', '우리 학교 식물원',
    'the pharmacy with the blue door', 'an old cinema on a tuesday', 'the quiet end of the platform', 'my first dorm', 'the kitchen after midnight'),
  ...said('우산 또 두고 옴', '떡국 두 그릇째', '눈 온다', '아 진짜 웃기네', '귤은 못 참지', '새벽 감성 무섭다', '이 빵 뭐야 너무 맛있어', '줄이어폰이 다시 좋아졌다', '알람 여섯 개 다 껐음', '내 옆자리 사람도 졸더라', '비밀번호 또 까먹음', '방금 별똥별 본 것 같아', '걷다 보니 한강이었다', '코트에 붕어빵 냄새 뱀', '누가 내 텀블러 가져감', '고양이가 나보다 바쁘다', '그건 좀 아닌데', '사진보다 실물이 낫네', '도넛은 구멍이 제일 아쉽다', '아무래도 겨울 체질인가 봄',
    'my socks never match', 'i talk to the kettle now', 'it smells like rain in here', 'today was mostly soup', 'you can hear the snow'),
  ...neither('젖은 운동화', '엄마가 싸 준 반찬', '다음 역', '버스 창문 낙서', '두 번 접은 쪽지', '학교 앞 떡볶이', '카페 사장님 고양이', '겨울방학 계획', '바다색 볼펜', '창가에 둔 선인장', '제일 좋아하는 계단참 낙서', '노을 색 코트', '시장 떡집 아저씨', '도서관 책 냄새', '늦잠', '비 오는 날의 플레이리스트', '반만 먹은 샌드위치', '졸업식 꽃다발', '공원 산책하기', '체육관 열쇠', '마당 있는 집 그림', '조용한 모임', '다 식은 붕어빵', '오늘의 이해', '엽서 뒷면',
    'the smell of the library', 'a kitchen timer', 'bench press playlist', 'soup recipes', 'the park ranger'),
];
export const THIRD_WANTS: ReadonlyArray<readonly [string, boolean]> = [
  ...yes('언젠가 할 줄 아는 악기 하나 만들고 싶다', '나만의 향초 만들어 보고 싶다', '밤 기차 타고 바다까지 가 보고 싶다', '서핑 배우고 싶다', '작은 영화제 열어 보고 싶다', '올겨울엔 만두 직접 빚어 봐야지', '언젠가 옥상에서 공연하고 싶다', '낡은 자전거 고쳐서 타 보고 싶다', '제빵 배워서 동네 빵집 차리고 싶다', '우리 동네 지도 직접 그려 보고 싶다', '별 잘 보이는 데서 하룻밤 자 보고 싶다', '졸업하면 섬에서 한 달 살아 봐야지', '새벽에 여는 도서관 있으면 좋겠다', '내가 쓴 노래 무대에서 불러 보고 싶어', '수화 배워 봐야지', '전국 분식집 지도 만들 거야', '오래된 극장 하나 살리고 싶다', '종이로만 된 도시 만들어 보고 싶다', '언젠가 등대에서 살아 보고 싶다', '친환경 비누 만들어서 팔고 싶다',
    'I want to build a tiny boat', 'someday i’ll open a soup place', 'i want to learn how to fix watches', 'I’d love to write a play about elevators', 'one day i will walk across the country', 'i want to record the sounds of my town'),
  ...no('과거로 가 보고 싶다', '이 수업 드랍하고 싶다', '핑계 하나 만들어 봐야지', '학점 복구하고 싶다', '배우고 싶은 게 없다', '투명 인간 돼 보고 싶다', '저 사람 인생 살아 보고 싶다', '운전면허 필기 붙어야지', '보고서 써 봐야지', '한 번쯤 다 버리고 떠나고 싶다', '복권 한 장 긁어 봐야지', '엄마한테 요리 배워야지', '예전엔 카페 차리고 싶었다', '통장 만들어야지', '친구가 밴드 하고 싶다 함', '프사 새로 찍고 싶다', '저 강아지 키우고 싶다', '동거 해 보고 싶다', '소개팅 해 보고 싶다', '여권 사진 찍어야지', '휴학하고 여행 가고 싶다', '앞머리 만들고 싶다', '피어싱 뚫어 보고 싶다', '진로 상담 해 봐야지', '눈썹 그려 봐야지', '자리 만들어 봐야지', '한 대만 피워 보고 싶다', '기타 배우고 싶다 했더니 다들 웃음', '하루 종일 게임 해 보고 싶다', '이 노래 만든 사람 만나고 싶다',
    'i want to learn to stop caring', 'i want to make him jealous', 'I want to write this off', 'i want to run into the sea and stay there', 'someday i will make rent', 'i want to live in bed', 'i want to open my window but it is cold', 'I want to build muscle by summer'),
];

export const LAST_WANTS: ReadonlyArray<readonly [string, boolean]> = [
  ...yes('기차로 전국 한 바퀴 돌아 보고 싶다', '드럼 배우고 싶다', '작은 라디오 방송 만들어 보고 싶다', '언젠가 비 오는 날만 여는 카페 하고 싶다', '올해는 꼭 단편 소설 하나 써 봐야지', '할머니 레시피로 책 만들고 싶다', '목공 배워서 책상 직접 만들고 싶다', '골목 사진전 열고 싶다', '바다 보이는 데서 일 년만 살아 보고 싶다', '동네 고양이 지도 만들고 싶다', '빈 가게 빌려서 하루짜리 전시 해 보고 싶다', '언젠가 내 이름으로 된 노래 내고 싶다', '손으로 간판 그리는 거 배워 봐야지', '우주 나오는 연극 써 보고 싶다', '김밥 백 가지 만들어 보고 싶다', '종점까지 버스 타 보고 싶다', '학교 옥상에 텃밭 만들고 싶다', '필름 현상 직접 해 보고 싶다', '별 보는 동아리 만들고 싶다', '산속에 작은 도서관 짓고 싶다',
    'i want to open a cafe that only plays rain', 'someday i’ll write a cookbook', 'i want to learn pottery this year', 'I’d love to film my street for a year', 'i want to build a treehouse', 'I want to start a tiny radio station', 'one day i will grow my own tea'),
  ...no('카페 가고 싶다', '노래 끄고 싶다', '책 그만 사야지', '영화 보고 싶다', '기타 팔아야지', '가방 사고 싶다', '케이크 먹고 싶다', '바다에 뛰어들고 싶다', '자전거 자물쇠 바꿔야지', '도서관 책 반납해야지', '앱 다 지우고 싶다', '게임 앱 만들어 달라고 해야지', '책 쓰고 싶었던 적 있음', '카페 차리고 싶다는 친구', '식당 일 그만하고 싶다', '섬에 갇혀 살고 싶다', '도시 떠나고 싶다', '핸드폰 바다에 던지고 싶다', '기차 안에서 울고 싶다', '피아노 학원 끊고 싶다', '그림 그만 그리고 싶다', '집에서 영화나 볼래', '걔 노래 불러 주고 싶다', '단편 영화 찍고 싶었는데 찍음', '꽃 받고 싶다', '술 한잔 하는 가게 가고 싶다', '노래 하나 만들어야 하는데 하기 싫다', '의자 부수고 싶다', '책 열 권 읽어야지', '케이크 만들다 망함',
    'i want to leave this kitchen', 'i want to sell my guitar', 'i want to burn this book', 'i want to finish the book', 'someday i will clean the garden', 'I want to write a bad review of this place', 'i want to run out of this shop', 'i want to make my ex a playlist', 'i want to walk home', 'I want to open the window'),
];
