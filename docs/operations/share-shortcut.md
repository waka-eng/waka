# "WAKA에 저장", the iPhone Shortcut

It puts WAKA in the iPhone's share sheet. It is built once, by hand, in Apple's
Shortcuts app, because Apple lets nobody else sign one. It asks nothing while
saving: what is shared is private, always.

**Nobody has built it yet.** No tap below has been tried on an iPhone. The server's
side is tested (`share-door.db.test.ts`).

## 이름이 다를 수 있어요

아래 이름은 **대부분 기억으로 적었어요.** 폰에 똑같은 이름이 없으면 비슷한 걸 고르면 돼요.

| 이름 | 어디서 확인했나 |
| --- | --- |
| URL의 콘텐츠 가져오기 (Get Contents of URL), 요청 본문 (Request Body), 파일 (File), POST, 가져오기 질문 (import question), iCloud 링크 복사 (Copy iCloud Link) | 영어 이름은 Apple 설명서에서 봤어요. **한국어 이름은 기억이에요** |
| 이미지 변환 | 한국어로 된 다른 안내에서 봤어요. 영어 Convert Image는 기억이에요 |
| 나머지 전부: 이름 변경, ⓘ, 공유 시트에서 보기, 단축어 입력, 텍스트, 유형 가져오기, 만약, 그렇지 않으면, 만약 종료, 만약 결과, 이미지 크기 조절, 가장 긴 변, 더 보기, 방법, 헤더, 알림 보기, 단추가 있는 자리 | **기억이에요** |

## 만드는 법 (아이폰, 20분쯤)

**시작하기 전에**

- 아이폰에 **단축어** 앱이 있어요. 없으면 App Store에서 ‘단축어’를 받아요. iCloud에 로그인되어 있어야 해요.
- 이 글은 컴퓨터로 보고, 만드는 건 아이폰으로 하면 편해요.
- 아래 네 줄은 틀리기 쉬우니 나에게 보내 두고 **복사해서 붙여 넣어요.**

```
WAKA에 저장
WAKA에서 복사한 키를 붙여 넣어 주세요 / Paste the key you copied in WAKA
https://dev.waka.im/api/share-door
Authorization
```

**단축어 앱은 이렇게 생겼어요.** 하나의 단축어는 네모 칸이 위에서 아래로 이어진 거예요. 칸 하나가 할 일 하나예요.

- **칸 넣기**: 화면 아래 **동작 검색**에 이름을 쓰고, 나온 걸 눌러요. 새 칸은 **늘 맨 아래**에 붙어요.
- **칸 옮기기**: 칸을 꾹 눌러 끌어요.
- **칸 안의 색 있는 글자**: 누르면 바꿀 수 있어요. 앱이 알아서 채워 둔 게 아래와 다르면 눌러서 바꿔요.
- **앞에서 나온 것 넣기**: 빈칸을 누르면 키보드 바로 위에 ‘단축어 입력’ 같은 이름이 줄지어 나와요. 안 보이면 그 줄을 옆으로 밀어요. 글자로 쓰지 말고 눌러서 넣어요.
- 잘못 넣었으면 칸의 **×**로 지워요. 저장은 저절로 돼요.

**1. 새로 만들기**
1. 단축어 앱 오른쪽 위 **＋**.
2. 맨 위 이름을 누르고 **이름 변경**. `WAKA에 저장`을 붙여 넣어요.

**2. 공유 버튼에 나오게 하기**
1. **ⓘ**를 누르고 **공유 시트에서 보기**를 켜요. **완료**.
2. 맨 위에 칸이 하나 생겨요. 무엇을 받는지 적힌 색 글자를 눌러 **이미지, URL, Safari 웹 페이지, 텍스트**만 남기고 다 꺼요.
3. 같은 칸에 입력이 없으면 어떻게 할지 있으면 **계속**.

**3. 키가 들어갈 칸** (다른 텍스트 칸을 만들기 전에 해요. 나중에 하면 둘을 헷갈려요)
1. **텍스트**를 넣어요. **아무것도 쓰지 않아요.**
2. **ⓘ** → **설정** → **가져오기 질문 추가** → 방금 넣은 **텍스트**.
3. 질문에 두 번째 줄을 붙여 넣어요. 기본 답은 비워 둬요. **완료**.

지금 키를 넣지 않아도 돼요. 이 단축어를 추가하는 사람에게 아이폰이 물어봐요.

**4. 사진인지 글인지 나누기**
1. **유형 가져오기**를 넣어요. 무엇의 유형인지는 **단축어 입력**.
2. **만약**을 넣어요. **만약**, **그렇지 않으면**, **만약 종료** 세 줄이 생겨요. 첫 줄을 이렇게 맞춰요: **유형**, **다음과 같음**, `이미지`.
3. **이미지 크기 조절**을 넣고, **만약**과 **그렇지 않으면** 사이로 끌어요. 이미지는 **단축어 입력**, 크기는 **가장 긴 변** `2048`.
4. **이미지 변환**을 넣고, 바로 그 아래로 끌어요. 형식은 **JPEG**.
5. **텍스트**를 하나 더 넣고, **그렇지 않으면**과 **만약 종료** 사이로 끌어요. 안에는 **단축어 입력** 하나만.

**5. WAKA로 보내기** (여기부터는 만약 종료 아래예요. 끌지 않아도 돼요)
1. **URL의 콘텐츠 가져오기**를 넣고, 주소에 세 번째 줄을 붙여 넣어요.
2. 칸의 **더 보기**(또는 화살표)를 눌러 펼쳐요. **방법**은 **POST**.
3. **헤더**에서 새로 추가. 왼쪽에 네 번째 줄(`Authorization`)을 붙여 넣어요. 오른쪽에는 `Bearer`를 쓰고, **한 칸 띄고**, 3번의 **텍스트**를 눌러 넣어요.
   이름이 같은 **텍스트**가 둘이에요. 위에서 첫 번째, 비어 있는 그 칸이에요.
4. **요청 본문**은 **파일**. 파일은 **만약 결과**.

**6. 답 보여 주기**
1. **알림 보기**를 넣고, 있던 글을 지우고 **URL의 콘텐츠**를 넣어요. ‘저장했어요’ 같은 말은 WAKA가 보내요.

다 만들면 위에서부터 이 순서예요.

```
공유 시트에서 받기
텍스트 (비어 있음)
유형 가져오기 : 단축어 입력
만약  유형 = 이미지
    이미지 크기 조절 : 단축어 입력, 가장 긴 변 2048
    이미지 변환 : JPEG
그렇지 않으면
    텍스트 : 단축어 입력
만약 종료
URL의 콘텐츠 가져오기 : POST, Authorization = Bearer 텍스트, 파일 = 만약 결과
알림 보기 : URL의 콘텐츠
```

**7. 링크 만들기**
1. **첫 번째 텍스트 칸이 비어 있는지 보세요.** 키가 들어 있으면 그 링크를 받은 사람 모두가 내 계정에 저장하게 돼요.
2. **완료**로 나와서, 목록에서 단축어를 꾹 누르고 **공유** → **iCloud 링크 복사**.
3. 그 링크를 코드에 넣을 사람에게 보내요. 넣는 곳은 `packages/web/src/lib/share-shortcut.ts` 한 줄이에요.

**8. 해 보기.** dev에 링크가 올라가면 아이폰에서 dev의 설정 → **다른 앱에서 가져오기** → **아이폰 공유 버튼으로 저장하기**를 눌러요. 남들과 똑같이 해 보는 거예요. 내가 만든 단축어를 바로 쓰면 키가 없어서 “WAKA와 연결이 끊겨 있어요”라고 나와요.

**9. 진짜로 내보내기.** 다 되면 5번의 주소를 `https://waka.im/api/share-door`로 바꾸고, **7번을 다시 해요.** 링크는 복사한 때의 모습 그대로라, 고친 다음에는 새 링크가 있어야 해요.

### 잘 안 되면

| 이렇게 나오면 | 이렇게 해요 |
| --- | --- |
| 공유를 눌러도 ‘WAKA에 저장’이 없어요 | 공유 화면을 맨 아래까지 내려 봐요. 없으면 2번을 다시 봐요 |
| “WAKA와 연결이 끊겨 있어요” | `Bearer`와 키 사이가 한 칸인지, 넣은 게 첫 번째 텍스트인지 봐요 |
| “여기서는 사진, 링크, 글만 보낼 수 있어요” | 사진이면 4번이 글 쪽으로 간 거예요. 만약의 말이 `이미지`인지 봐요. 글이면 두 번째 **텍스트** 아래에 **이름 설정**을 넣고 `share.txt`라고 써요 |
| 알림이 안 떠요 | 아이폰 설정 → 알림 → 단축어를 켜요. 저장은 됐을 수 있으니 WAKA를 봐요 |
| 연결해도 되는지 물어요 | **항상 허용**. 처음 한 번이에요 |
| 영어로 쓰는 아이폰에서 사진만 안 돼요 | 거기서는 유형이 `이미지`가 아니라 `Image`일 수 있어요. **만약**에 조건을 하나 더 넣어 둘 중 하나면 되게 해요. **꼭 영어 아이폰 하나로 해 봐요** |

## The same, in English

Names are from memory except those in the first row of the table above. One Shortcut serves both languages,
so its name stays `WAKA에 저장`: there is room for one link.

A Shortcut is a column of boxes. Search at the bottom adds one, always **last**; hold and drag to move it.
Coloured words can be pressed. To put in something from an earlier box, press the field and choose it from the row
over the keyboard.

1. **Shortcuts**, **＋**. Press the name, **Rename**.
2. **ⓘ**, turn on **Show in Share Sheet**, **Done**. In the box that appears leave only **Images, URLs, Safari web pages, Text**. If there is no input: **Continue**.
3. Add **Text** and leave it empty. **ⓘ**, **Setup**, **Add Import Question**, that Text, the question above, no default.
4. Add **Get Type** of **Shortcut Input**. Add **If**: *Type* **is** `Image` (on a Korean iPhone, `이미지`).
   Drag **Resize Image** (Shortcut Input, longest edge 2048) and **Convert Image** (JPEG) under If. Drag a second **Text** holding only *Shortcut Input* under Otherwise.
5. After End If: **Get Contents of URL**, `https://dev.waka.im/api/share-door`. Open it up: Method **POST**; header `Authorization` = `Bearer`, one space, the **first**, empty Text; Request Body **File** = **If Result**.
6. **Show Notification** with *Contents of URL*.
7. **Look that the first Text is empty.** Hold the Shortcut in the list, **Share**, **Copy iCloud Link**. It goes in `packages/web/src/lib/share-shortcut.ts`.
8. Try it on dev from Settings, as anybody would. Then change the address to `https://waka.im/api/share-door` and **copy a new link**: a link holds the Shortcut as it was when it was copied.

**If a link with your key in it got out:** Settings, Bring in from other apps, Save with the iPhone share button,
**Disconnect it**. That key is dead at once.

## The gate (goal Phase 5)

On a physical iPhone, on dev. `WAKA_COHORTS` does not matter any more. While the
link is not in the code, Settings does not offer it, so the first link goes to dev.

| Do this | See this |
| --- | --- |
| Settings → 다른 앱에서 가져오기 → 아이폰 공유 버튼으로 저장하기 → ‘WAKA에 저장’ 추가 | the Shortcut's page opens, from one press |
| Add it, and paste when it asks | the key is what gets pasted |
| Come back to WAKA before using it | the page still offers to finish, and does not say it is connected |
| Screenshot a slide → Share → WAKA에 저장 | nothing is asked but Allow, the first time; "저장했어요. 나만 볼 수 있어요." |
| Open that inspiration after a minute | its words have been read |
| Share a Safari page | saved with its link, and private |
| Share some selected words | saved as they are |
| A photo, on an iPhone in English | saved. The word the If compares may be in the phone's language |
| Two photos together | not known. The server takes one thing at a time |
| Share the same screenshot again | still one inspiration |
| Share an exported chat with somebody else in it | "다른 사람 말이 섞인 대화는 저장하지 않아요…", and nothing is saved |
| Disconnect, then share | "WAKA와 연결이 끊겨 있어요…", and nothing is saved |
| Do the first row again from WAKA opened from the home screen, and in the app | the same. A page opened from the home screen may copy or open links differently |

## What the key can do, and how much

`waka_share_…` reaches `POST /api/share-door` and nothing else: it cannot read,
edit or delete, and cannot see a program. It never expires; it ends when they
press **연결 끊기**.

| | |
| --- | --- |
| Keys one person may hold, of every kind | 5. A new press ends a key that was never used, so trying again uses up none |
| One request | 4 MB, or 8,000 letters |
| Inspirations by this door, one person, in any hour | 60, sent together or one by one, then "나중에 다시 해 주세요" and nothing is saved |
| Pictures, one person, each clock hour, with those added in WAKA | 20 |

**At the hourly limit on reading** (60 jobs, about ten inspirations:
`lib/model-budget.ts`) saving does not stop. The phone says it is saved, and it
is. What waits, up to an hour, is WAKA reading a picture's words, its thought
about it and 요즘 드는 생각. The phone does not say that anything waits.

It cannot show anything to anybody: what comes in is private, whatever the
address says.
