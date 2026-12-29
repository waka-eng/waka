# "WAKA에 저장", the iPhone Shortcut

It puts WAKA in the iPhone's share sheet. It is built once, by hand, in Apple's
Shortcuts app, because Apple lets nobody else sign one. About ten minutes.
**Not yet built, so no tap below has been tried on an iPhone, and the names of
Apple's actions may differ by a word.** The server's side is tested
(`share-door.db.test.ts`).

It asks nothing while saving: what is shared is private, always. Somebody who
wants it in their program puts it there in WAKA.

## 만드는 법 (아이폰, 10분)

준비: 아이폰, 그리고 그 아이폰의 iCloud 계정.

**1. 새로 만들기**
1. **단축어** 앱을 열고 오른쪽 위 **＋**를 눌러요.
2. 맨 위 이름을 눌러 **이름 변경** → `WAKA에 저장`.

**2. 공유 버튼에 나오게 하기**
1. 아래 **ⓘ**를 누르고 **공유 시트에서 보기**를 켜요. **완료**.
2. 맨 위에 생긴 줄에서 **받을 것**을 눌러 **이미지, URL, Safari 웹 페이지, 텍스트**만 남겨요.
3. 같은 줄의 “입력이 없는 경우”는 **계속**.

**3. 키를 넣을 자리**
1. 아래 검색에서 **텍스트**를 찾아 넣어요. **비워 두세요.**
2. 다시 **ⓘ** → **설정** → **가져오기 질문 추가**. 방금 넣은 텍스트를 고르고, 질문은
   `WAKA에서 복사한 키를 붙여 넣어 주세요`, 기본값은 비워요.

**4. 사진과 글 나누기**
1. **유형 가져오기**를 넣고, 대상은 **단축어 입력**.
2. **만약**을 넣고, 조건은 **유형 / 다음과 같음 / 이미지**.
3. “만약” 아래에 차례로: **이미지 크기 조절**(단축어 입력, 가장 긴 변 2048) → **이미지 변환**(JPEG) →
   **변수 설정** 이름 `보낼 것`.
4. “그렇지 않으면” 아래에: **텍스트**(안에 **단축어 입력** 변수 하나) → **이름 설정** `share.txt` →
   **변수 설정** 이름 `보낼 것`.

**5. 보내기**
1. “만약 종료” 아래에 **URL의 콘텐츠 가져오기**. 주소는 `https://waka.im/api/share-door`
   (시험할 때는 `https://dev.waka.im/api/share-door`).
2. **더 보기**를 열고 방법은 **POST**.
3. **헤더 추가**: 키 `Authorization`, 텍스트 `Bearer ` 다음에 3번의 **텍스트** 변수. `Bearer`와 변수 사이는 한 칸.
4. **요청 본문**은 **파일**, 파일은 변수 `보낼 것`.

**6. 답 보여 주기**
1. **알림 보기**를 넣고 내용은 **URL의 콘텐츠**. 저장됐는지는 WAKA가 그 사람의 언어로 답해요.

**7. 나눠 주기**
1. **3번의 텍스트가 비어 있는지 꼭 보세요.** 키가 들어 있으면 그 링크를 받은 사람 모두가 내 계정에 저장하게 돼요.
2. 단축어를 길게 누르고 **공유** → **iCloud 링크 복사**.
3. 그 링크를 `packages/web/src/lib/share-shortcut.ts`에 넣어요. 그 버전이 올라가면 설정 →
   **다른 앱에서 가져오기**에 **아이폰 공유 버튼으로 저장하기**가 나와요.

## Building it (iPhone, ten minutes)

You need an iPhone signed in to iCloud.

**1. Start.** Open **Shortcuts**, press **＋**. Press the name at the top, **Rename**, `WAKA에 저장`.
(One Shortcut serves both languages. A second one named `Save to WAKA` is a second link, and there is room for one.)

**2. Put it in the share sheet.** Press **ⓘ**, turn on **Show in Share Sheet**, **Done**. In the new
first row press what it receives and leave only **Images, URLs, Safari web pages, Text**. If there is no
input: **Continue**.

**3. A place for the key.** Add **Text** and **leave it empty**. Press **ⓘ** again, **Setup**, **Add import
question**, choose that Text. Question: `WAKA에서 복사한 키를 붙여 넣어 주세요 / Paste the key you copied in WAKA`. No default.

**4. Pictures or words.** Add **Get Type** of **Shortcut Input**, then **If** *Type* **is** *Image*:
- under If: **Resize Image** (Shortcut Input, longest edge 2048), **Convert Image** to JPEG, **Set Variable** `Body`;
- under Otherwise: **Text** holding only *Shortcut Input*, **Set Name** `share.txt`, **Set Variable** `Body`.

**5. Send.** After End If add **Get Contents of URL**: `https://waka.im/api/share-door`
(`https://dev.waka.im/api/share-door` while testing). **Show More**: Method **POST**; a header
`Authorization` whose value is `Bearer `, one space, then the **Text** from step 3; Request Body **File** = `Body`.

**6. Say what happened.** Add **Show Notification** with *Contents of URL*. WAKA answers in the person's language.

**7. Hand it out.** **Check that the Text in step 3 is empty.** With a key in it, everybody who has the link
saves into your account. Then long-press the Shortcut, **Share**, **Copy iCloud Link**, and put the link in
`packages/web/src/lib/share-shortcut.ts`. Once that ships, Settings, **Bring in from other apps** shows
**Save with the iPhone share button**.

If a link with your key in it got out: Settings, Bring in from other apps, Save with the iPhone share button,
**Disconnect it**. That key is dead at once.

## The gate (goal Phase 5)

On a physical iPhone, on dev. `WAKA_COHORTS` does not matter any more. While the
link is not in the code, make a key for the test from a build that has it.

| Do this | See this |
| --- | --- |
| Settings → 다른 앱에서 가져오기 → 아이폰 공유 버튼으로 저장하기 → ‘WAKA에 저장’ 추가 | the Shortcut's page opens, from one press |
| Add it, and paste when it asks | the key is what gets pasted |
| Come back to WAKA before using it | the page still offers to finish, and does not say it is connected |
| Screenshot a slide → Share → WAKA에 저장 | nothing is asked but Allow, the first time; "저장했어요. 나만 볼 수 있어요." |
| Open that inspiration after a minute | its words have been read |
| Share a Safari page | saved with its link, and private |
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
| Inspirations by this door, one person, in any hour | 60, then "나중에 다시 해 주세요" and nothing is saved |
| Pictures, one person, each clock hour, with those added in WAKA | 20 |

**At the hourly limit on reading** (60 jobs, about ten inspirations:
`lib/model-budget.ts`) saving does not stop. The phone says it is saved, and it
is. What waits, up to an hour, is WAKA reading a picture's words, its thought
about it and 요즘 드는 생각. The phone does not say that anything waits.

`?to=cohort` is still understood by the server while cohorts are on. The
Shortcut does not send it.
