# The phone apps: sending them to testers, and telling a phone

Two things, and neither happens by itself.

- **Sending the app to testers**: two workflows, started by hand.
  `.github/workflows/iphone-app.yml` (TestFlight) and `android-app.yml` (Google
  Play's internal testing). A small Linux job looks for the secrets first; if one is
  missing it says which and stops, before a Mac is used.
- **Telling a phone** something comes with pull request 1086: the server part, the admin page
  and the names below are its own. Until that is on the site nothing is told, whatever is set.

[한국어](#한국어) · [English](#english)

| Name in GitHub | Kind | For |
| --- | --- | --- |
| `APPLE_STORE_KEY` | secret | sending the iPhone app |
| `APPLE_STORE_KEY_ID` | secret | sending the iPhone app |
| `APPLE_STORE_ISSUER_ID` | secret | sending the iPhone app |
| `WAKA_APPLE_TEAM_ID` | variable | the iPhone app |
| `ANDROID_UPLOAD_KEYSTORE` | secret | signing the Android app |
| `ANDROID_UPLOAD_PASSWORD` | secret | signing the Android app |
| `PLAY_SERVICE_ACCOUNT` | secret | sending the Android app |
| `ANDROID_GOOGLE_SERVICES` | secret | an Android app that can be told things |
| `APNS_KEY_P8_PRODUCTION` | secret | telling an iPhone. Set it after the next two |
| `WAKA_APNS_KEY_ID_PRODUCTION` | variable | telling an iPhone |
| `WAKA_APNS_TEAM_ID_PRODUCTION` | variable | telling an iPhone: the same ten characters as `WAKA_APPLE_TEAM_ID` |
| `FCM_SERVICE_ACCOUNT_JSON_PRODUCTION` | secret | telling an Android phone |
| `WAKA_ASK_AI_PRODUCTION` | variable | `1`: the server keeps to what people who use an asking app answer about AI (App Review 5.1.2); `all`: everybody is asked. Set and deploy it **before** the next one |
| `WAKA_ASK_AI` | variable | `1`: the next app asks before anything of theirs is sent to an AI company. Its words are a draft: set it once the founder has read them |
| `WAKA_PUSH_READY` | variable | which apps may ask to tell people: the same words. Set it last |

## 한국어

화면의 메뉴 이름은 가끔 바뀌어요. 똑같은 말이 안 보이면 가장 비슷한 걸 고르세요.

**GitHub에 넣는 곳.** 저장소 → Settings → Secrets and variables → Actions. 비밀 값은
**Secrets** 탭의 New repository secret, 나머지는 **Variables** 탭의 New repository
variable. 이름은 위 표에 있는 그대로, 값은 받은 그대로 붙여 넣어요. 비밀 값은 채팅이나
메일로 보내지 마세요. 넣고 나면 GitHub도 다시 보여주지 않아요.

### 한 번 만드는 값

| 저장소가 | 아이폰 (GitHub의 Mac) | 안드로이드 (Linux) |
| --- | --- | --- |
| 공개 | 0달러 | 0달러 |
| 비공개 | 1분에 0.062달러. 15~25분이면 1~1.6달러, 많아야 약 2.8달러(45분에 멈춰요) | 1분에 0.006달러. 많아야 약 0.2달러(30분에 멈춰요) |

아직 돌려 본 적이 없어서 15~25분은 짐작이에요. 비공개면 요금제에 든 한 달 몫을 먼저 써요.
그 몫을 다 썼는데 결제 수단이나 한도가 없으면 만들기가 시작되지 않으니, 내는 주에는 미리
Settings → Billing을 봐요. 값은 GitHub의 [요금표](https://docs.github.com/en/billing/reference/actions-runner-pricing)에서
2026-12-31에 검색으로 본 것이에요. 바뀔 수 있어요. 두 작업은 공개든 비공개든 똑같이 돌아요.

### 1. 아이폰 앱을 테스터에게

비용은 Apple 개발자 등록이 1년에 99달러예요. GitHub의 Mac을 쓰는 값은 저장소가
공개인지에 달렸어요 ([한 번 만드는 값](#한-번-만드는-값)).

1. **등록.** developer.apple.com/programs → Enroll. 확인에 며칠 걸릴 수 있어요.
2. **앱의 이름표.** developer.apple.com/account → Identifiers → + → App IDs → App.
   Bundle ID는 Explicit으로 `im.waka.app`. **Push Notifications**, **Associated Domains**,
   **Sign in with Apple**을 켜고 저장해요. 이미 있으면 열어서 셋이 켜져 있는지만 봐요.
   - **공유 메뉴의 WAKA**도 자리가 필요해요. Identifiers → + → **App Groups** → `group.im.waka.app`.
     `im.waka.app`에서 **App Groups**를 켜고 이 묶음을 골라요. 그다음 App ID를 하나 더:
     `im.waka.app.share`, App Groups만 켜고 같은 묶음이에요.
   - **Apple이 우리에게 알려 줄 주소.** `im.waka.app`의 Sign in with Apple → Configure →
     Server-to-Server Notification에 `https://waka.im/api/auth/apple/notifications`. 한국
     개발자는 이게 있어야 웹 로그인(Services ID)을 등록할 수 있어요.
     **순서:** ① `WAKA_APPLE_CLIENT_IDS_PRODUCTION`(Variables)에 `im.waka.app`만 넣고 배포
     → ② 이 주소를 저장 → ③ Services ID `im.waka.web` 만들기 → ④ 변수를
     `im.waka.web,im.waka.app`으로 바꾸고 다시 배포. ④ 전에는 사이트에 Apple 버튼이 안
     보여요. ③보다 ④를 먼저 하면 눌러도 안 되는 버튼이 생겨요 (`sign-in-with-apple.md`).
3. **`WAKA_APPLE_TEAM_ID`** (Variables). developer.apple.com/account 아래쪽 Membership
   details의 Team ID, 열 글자예요.
4. **앱 자리.** appstoreconnect.apple.com → Apps → + → New App. iOS를 고르고, 이름을 쓰고,
   Bundle ID는 `im.waka.app`, SKU는 아무 글자나.
5. **열쇠.** App Store Connect → Users and Access → Integrations → App Store Connect API →
   Team Keys. 처음이면 Request Access를 눌러요. + → 이름은 `WAKA build`, Access는
   **Admin**. 앱에 서명까지 하려면 Admin이어야 해요.
   - `APPLE_STORE_ISSUER_ID`: 표 위의 Issuer ID를 복사해요.
   - `APPLE_STORE_KEY_ID`: 방금 만든 줄의 Key ID예요.
   - `APPLE_STORE_KEY`: Download로 받은 `.p8` 파일을 텍스트 편집기로 열어 **BEGIN 줄부터
     END 줄까지 전부** 붙여 넣어요. 파일은 한 번만 받을 수 있으니 안전한 곳에 두세요.
6. **돌리기 전에.** https://waka.im/api/auth/apple/config 에 `"native":true`가 보여야 해요.
   없으면 앱에 Apple도 Google도 안 나와요. 앱이 나간 뒤에는
   `WAKA_APPLE_CLIENT_IDS_PRODUCTION`을 비우지 마세요. Google만 쓰는 사람이 못 들어와요.

   **돌리기.** GitHub → Actions → **iPhone app to TestFlight** → Run workflow → main →
   버전(예: 1.0) → Run workflow. 공유 메뉴 부분(ShareToWaka)에서 멈추면 share를
   **without**으로 다시 돌려요. 앱은 그대로이고, 다른 앱의 공유 메뉴에만 안 보여요.
7. **설치.** App Store Connect → 앱 → TestFlight. 처리가 끝나면 앱이 보여요. 암호화를 물으면
   앱이 쓰는 게 https뿐인지 확인하고 답해요. Internal Testing → + 로 묶음을 만들고 사람을
   더하면 메일이 가요. 그 사람은 아이폰에 TestFlight를 깔고 열면 돼요. 90일 뒤엔 새로
   보내야 해요. 학생들에게는 External Testing → + 로 묶음을 만들고 Public Link를 켜요. 첫
   앱은 Apple이 먼저 봐요. 앱스토어에 낼 때도 이 화면에 있는 앱을 골라요.

### 2. 안드로이드 앱을 테스터에게

비용은 Google Play 등록이 처음 한 번 25달러예요.

1. **등록.** play.google.com/console → 개발자 계정 만들기. 신분 확인이 있어요.
2. **앱 자리.** 앱 만들기 → 이름, 언어, 앱, 무료.
3. **서명 열쇠.** Mac의 터미널에서 한 줄씩. 두 번째 줄은 새 비밀번호를 두 번 물어요.

   ```sh
   openssl req -x509 -newkey rsa:2048 -sha256 -days 10000 -nodes -subj "/CN=WAKA" -keyout k.pem -out c.pem
   openssl pkcs12 -export -name waka -inkey k.pem -in c.pem -out waka-upload.p12
   base64 -i waka-upload.p12 | pbcopy
   rm k.pem c.pem
   ```

   - `ANDROID_UPLOAD_KEYSTORE`: 셋째 줄이 이미 복사해 뒀어요. 그대로 붙여 넣어요.
   - `ANDROID_UPLOAD_PASSWORD`: 방금 정한 비밀번호예요.
   - `waka-upload.p12`와 비밀번호는 안전한 곳에 두세요. 다음 버전도 같은 열쇠로 서명해야 해요.
4. **첫 번째는 손으로.** GitHub → Actions → **Android app to internal testing** → Run
   workflow → main, send는 **file**. 끝나면 그 실행 화면 아래 Artifacts에서
   `WAKA-android`를 받아 압축을 풀어요. Play Console → 테스트 → 내부 테스트 → 새 버전
   만들기 → `WAKA.aab`를 올려요. 테스터 탭에서 메일 주소를 더하고 링크를 보내요.
5. **`PLAY_SERVICE_ACCOUNT`** (두 번째부터). console.cloud.google.com에서 프로젝트를 고르고 →
   APIs & Services → Library → **Google Play Android Developer API** → Enable. 그다음 IAM &
   Admin → Service Accounts → Create, 이름 `waka-play`, 역할은 비워 둬요. 만든 계정 → Keys →
   Add key → Create new key → JSON. 받은 파일의 내용 전부가 값이에요. 그 계정의 메일 주소를
   Play Console → 사용자 및 권한 → 새 사용자 초대에 넣고, WAKA 앱에 **테스트 트랙 출시**
   권한만 줘요. 권한이 통하기까지 하루쯤 걸릴 수 있어요.
6. **다음부터.** 같은 화면에서 send를 **testers**로. "draft app"이라는 오류가 나면 Play의
   앱 정보가 덜 채워진 거예요. 채울 때까지 **draft**로 보내고 Play Console에서 눌러 내보내요.

### 3. 휴대폰에 알려 주기

1. **아이폰.** developer.apple.com/account → Keys → + → 이름 `WAKA push`, **Apple Push
   Notifications service (APNs)** 를 켜요. Configure가 있으면 환경은 **Sandbox & Production**
   둘 다, 범위는 팀 전체. Register → Download.
   - `WAKA_APNS_KEY_ID_PRODUCTION` (Variables): 그 화면의 Key ID, 열 글자.
   - `WAKA_APNS_TEAM_ID_PRODUCTION` (Variables): Team ID, 위의 `WAKA_APPLE_TEAM_ID`와 같은 열 글자.
   - `APNS_KEY_P8_PRODUCTION`: 받은 `.p8` 파일 내용 전부. 위의 `APPLE_STORE_KEY`와 **다른** 열쇠예요.
     **이것을 마지막에** 넣어요. 앞의 두 값 없이 이것만 있으면 배포가 멈춰요.
2. **안드로이드.** console.firebase.google.com → 프로젝트 만들기 → 앱 추가 → Android →
   패키지 이름 `im.waka.app`.
   - `ANDROID_GOOGLE_SERVICES`: 받은 `google-services.json` 내용 전부.
     그 안의 열쇠는 앱을 받은 누구나 꺼내 볼 수 있어요. console.cloud.google.com → APIs &
     Services → Credentials에서 그 열쇠를 열고 Application restrictions → **Android apps**에
     `im.waka.app`과 서명 인증서의 SHA-1을 넣어요. Play에서 받은 앱은 Play Console의 앱 서명
     화면에 있는 SHA-1, 직접 만든 파일은 업로드 열쇠의 SHA-1이에요. 넣은 뒤 알림이 오는지 봐요.
   - `FCM_SERVICE_ACCOUNT_JSON_PRODUCTION`: 톱니바퀴 → 프로젝트 설정 → 서비스 계정 → 새 비공개 키 생성.
     받은 파일 내용 전부.
3. **서버 켜기.** 값을 넣고 평소처럼 배포해요. 열쇠가 있으면 켜지고, 없으면 꺼져 있어요.
4. **우리끼리 먼저.** `WAKA_PUSH_READY`에 `ios`를 넣고 앱을 만들어 TestFlight의 Internal
   Testing에만 보내요. 앱에서 알림을 켠 다음, 어드민의 알림 화면에서 내 폰으로 시험해요.
5. **모두에게.** 시험 알림이 온 다음에 그 앱을 앱스토어에 내요. 서버가 못 보내는데 앱이 먼저
   물으면, 사람들이 허락하고도 아무것도 못 받아요.

**멈추려면** `APNS_KEY_P8_PRODUCTION`(안드로이드는 `FCM_SERVICE_ACCOUNT_JSON_PRODUCTION`)을 지우고 배포해요. 열쇠가 새어 나간 것 같으면 만든
곳에서 그 열쇠를 지우고 새로 만들어요.

**AI 회사에 보내기 전에 묻기.** 스위치는 둘이고, 서버가 먼저예요. 순서를 바꾸지 않아요.

1. `0170_ai_answer`까지 데이터베이스가 올라간 배포(API, 일꾼, 화면이 함께 올라가요).
2. `WAKA_ASK_AI_PRODUCTION`(Variables)에 `1`을 넣고 다시 배포. 여기까지는 아무도 묻지 않고 달라지는 것도 없어요.
3. `WAKA_ASK_AI`(Variables)에 `1`을 넣고 앱을 다시 만들기. 이 앱을 연 사람은 처음 저장하거나 대화할 때 한 번 물음을 받아요.

2번 없이 3번만 하면 앱은 묻지 않아요. 대답은 그 사람 계정에 시간과 함께 남고, 웹에서도 같아요. "네"가 있기 전에는
그 사람이 자기 WAKA에 저장하고, 쓰고, 사진으로 담고, 녹음한 것이 AI 회사로 가지 않아요. 저장은 그대로 돼요. 운영자가 강연 기록을 WAKA에 읽히면,
그 강연에서 소리 내어 한 말은 그 기록과 함께 가요. 이 대답은 그것까지 막지 않아요. 대답은 설정에서 언제든 바꿀 수 있어요. "아니요"는 이미 보낸 것을 되돌리지 못해요.
`WAKA_ASK_AI_PRODUCTION`을 `all`로 하면 웹만 쓰는 사람도 물어요. 지우고 배포하면 스위치를 켜기 전과 같아지고, 대답은 남지만
**지켜지지 않아요.** 누군가 "아니요"라고 했다면 끄지 마세요. 손으로 돌리는 도구(`tools/embeddings`, `tools/eval`)는 그 도구를 돌리는
곳에도 `WAKA_ASK_AI`가 같은 값으로 있어야 대답을 지켜요. 개발 서버의 이름은 `WAKA_ASK_AI_DEVELOPMENT`예요.

**누가 언제 받나요.** 폰에서 알림을 허락한 사람만, 그 폰이 있는 곳의 아침 9시부터 밤 10시
사이에만 받아요. 그 밖의 시간에 보낸 것은 아침까지 두지 않고 버려요. 위험한 말을 했거나 가장
최근 저장이 힘든 이야기인 사람에게는 이틀 동안 보내지 않아요. 보내는 사람은 몇 명이 받았는지만
알고, 다섯 명보다 적게 보냈다면 그것도 알 수 없어요.

## English

Menus get renamed now and then. If a word here is not on the screen, take the closest.

**Where it goes in GitHub.** The repository → Settings → Secrets and variables →
Actions. A secret goes under **Secrets**, New repository secret; the rest under
**Variables**, New repository variable. The name exactly as in the table, the value
exactly as you were given it. Never send a secret by chat or mail. Once it is in,
GitHub does not show it again either.

### What one build costs

| The repository is | iPhone (GitHub's Mac) | Android (Linux) |
| --- | --- | --- |
| public | $0 | $0 |
| private | $0.062 a minute: $1 to $1.60 for 15 to 25 minutes, about $2.80 at most (it stops at 45) | $0.006 a minute: about $0.20 at most (it stops at 30) |

Nobody has run it yet, so 15 to 25 minutes is a guess. A private repository uses its plan's
monthly amount first. When that is gone and there is no way to pay or the limit is reached,
no build starts, so look at Settings → Billing before the week of handing in. The prices are
from GitHub's [price list](https://docs.github.com/en/billing/reference/actions-runner-pricing),
as a search showed it on 2026-12-31, and may change. Both workflows run the same either way.

### 1. The iPhone app to testers

Apple's developer membership is $99 a year. What GitHub's Mac costs depends on
whether the repository is public ([what one build costs](#what-one-build-costs)).

1. **Join.** developer.apple.com/programs → Enroll. Checking can take some days.
2. **The app's name tag.** developer.apple.com/account → Identifiers → + → App IDs →
   App. Bundle ID: Explicit, `im.waka.app`. Turn on **Push Notifications**, **Associated
   Domains** and **Sign in with Apple**, and save. If it exists, open it and check the three.
   - **WAKA in the share menu** needs a place too. Identifiers → + → **App Groups** →
     `group.im.waka.app`. On `im.waka.app` turn on **App Groups** and choose it. Then one
     more App ID: `im.waka.app.share`, App Groups only, the same group.
   - **Where Apple tells us things.** On `im.waka.app`, Sign in with Apple → Configure →
     Server-to-Server Notification: `https://waka.im/api/auth/apple/notifications`. Developers
     in Korea cannot register the web sign-in (Services ID) without one.
     **The order:** (1) set `WAKA_APPLE_CLIENT_IDS_PRODUCTION` (Variables) to `im.waka.app`
     alone and deploy, (2) save this address, (3) make the Services ID `im.waka.web`,
     (4) change the variable to `im.waka.web,im.waka.app` and deploy again. Before (4) the
     site shows no Apple button. (4) before (3) puts up a button that fails
     (`sign-in-with-apple.md`).
3. **`WAKA_APPLE_TEAM_ID`** (Variables). developer.apple.com/account, Membership
   details, Team ID: ten characters.
4. **A place for the app.** appstoreconnect.apple.com → Apps → + → New App. iOS, a name,
   Bundle ID `im.waka.app`, any SKU.
5. **The key.** App Store Connect → Users and Access → Integrations → App Store Connect
   API → Team Keys. The first time, press Request Access. + → name `WAKA build`, Access
   **Admin**: a lesser one cannot sign the app.
   - `APPLE_STORE_ISSUER_ID`: the Issuer ID above the table.
   - `APPLE_STORE_KEY_ID`: the Key ID on the new line.
   - `APPLE_STORE_KEY`: press Download, open the `.p8` file in a text editor and paste
     **all of it, from the BEGIN line to the END line**. It can be downloaded once, so keep
     the file somewhere safe.
6. **Before you run it.** https://waka.im/api/auth/apple/config must say `"native":true`.
   Without it the app shows neither Apple nor Google. Once an app is out, never empty
   `WAKA_APPLE_CLIENT_IDS_PRODUCTION`: people who have only Google could not get in.

   **Run it.** GitHub → Actions → **iPhone app to TestFlight** → Run workflow → main → a
   version such as 1.0 → Run workflow. If it stops at the share menu's part (ShareToWaka),
   run it again with share: **without**. The app is whole; it is only missing from other
   apps' share menus.
7. **Install.** App Store Connect → the app → TestFlight. It shows once Apple is done with
   it. If asked about encryption, check that https is all the app uses and answer. Internal
   Testing → + makes a group; add people and each gets a mail. They install TestFlight on
   their iPhone and open it. After 90 days it has to be sent again. For students: External
   Testing → + makes a group, then turn on Public Link. Apple looks at the first one before
   anybody can open it. The App Store takes the same build, chosen on its own page.

### 2. The Android app to testers

Google Play is $25, once.

1. **Join.** play.google.com/console → create a developer account. They check who you are.
2. **A place for the app.** Create app → name, language, App, Free.
3. **The signing key.** In Terminal on a Mac, a line at a time. The second asks for a new
   password twice.

   ```sh
   openssl req -x509 -newkey rsa:2048 -sha256 -days 10000 -nodes -subj "/CN=WAKA" -keyout k.pem -out c.pem
   openssl pkcs12 -export -name waka -inkey k.pem -in c.pem -out waka-upload.p12
   base64 -i waka-upload.p12 | pbcopy
   rm k.pem c.pem
   ```

   - `ANDROID_UPLOAD_KEYSTORE`: the third line has already copied it. Paste.
   - `ANDROID_UPLOAD_PASSWORD`: the password you just chose.
   - Keep `waka-upload.p12` and its password somewhere safe. Every later version is signed
     with the same key.
4. **The first one by hand.** GitHub → Actions → **Android app to internal testing** → Run
   workflow → main, send: **file**. When it is done, download `WAKA-android` under Artifacts
   at the bottom of that run, and unzip it. Play Console → Testing → Internal testing →
   Create new release → upload `WAKA.aab`. On the Testers tab add mail addresses and send
   them the link.
5. **`PLAY_SERVICE_ACCOUNT`** (from the second one on). console.cloud.google.com, choose a
   project → APIs & Services → Library → **Google Play Android Developer API** → Enable.
   Then IAM & Admin → Service Accounts → Create, name `waka-play`, no role. Open it → Keys →
   Add key → Create new key → JSON. The whole file is the value. Put that account's mail
   address in Play Console → Users and permissions → Invite new users, and give it only
   **Release to testing tracks**, for WAKA alone. It can take a day to work.
6. **After that**, the same screen with send: **testers**. An error about a "draft app" means
   Play's own page about the app is not filled in yet. Until it is, send **draft** and press
   release in Play Console.

### 3. Telling a phone

1. **iPhone.** developer.apple.com/account → Keys → + → name `WAKA push`, turn on **Apple
   Push Notifications service (APNs)**. If there is a Configure, take **Sandbox &
   Production** and the whole team. Register → Download.
   - `WAKA_APNS_KEY_ID_PRODUCTION` (Variables): the Key ID on that page, ten characters.
   - `WAKA_APNS_TEAM_ID_PRODUCTION` (Variables): the Team ID, the same as `WAKA_APPLE_TEAM_ID`.
   - `APNS_KEY_P8_PRODUCTION`: all of that `.p8` file. **Not** the same key as
     `APPLE_STORE_KEY`. **Set it last:** alone, without the two above, it stops every deploy.
2. **Android.** console.firebase.google.com → create a project → Add app → Android →
   package name `im.waka.app`.
   - `ANDROID_GOOGLE_SERVICES`: all of the `google-services.json` it gives you.
     Anybody who has the app can take out the key inside it. In console.cloud.google.com → APIs
     & Services → Credentials open that key, Application restrictions → **Android apps**, and
     give `im.waka.app` with the SHA-1 of the signing certificate: for an app from Play the one
     on Play Console's app signing page, for a file you made the upload key's. Then see that a
     notice still arrives.
   - `FCM_SERVICE_ACCOUNT_JSON_PRODUCTION`: the gear → Project settings → Service accounts →
     Generate new private key. All of that file.
3. **Turn the server on.** Set the values and deploy as usual. With the key it is on, without
   it off.
4. **Ourselves first.** Set `WAKA_PUSH_READY` to `ios`, make an app and send it to Internal
   Testing in TestFlight only. Turn notices on in it, then send a test to your own phone from
   the admin page.
5. **Everybody.** Once the test has arrived, hand that app in to the store. If the app asks
   while the server cannot send, people say yes and hear nothing.

**Asking before anything goes to an AI company.** Two switches, the server's first. Keep the order.

1. A deploy with the database at `0170_ai_answer` (API, worker and page go up with it).
2. `WAKA_ASK_AI_PRODUCTION` (Variables) to `1`, and deploy again. Nobody is asked yet and nothing changes.
3. `WAKA_ASK_AI` (Variables) to `1`, and build the app again. Whoever opens that app is asked once, when they first save or chat.

With 3 and not 2, the app asks nobody. The answer is kept on the person's account with its time and holds on the web too. Until a
yes, what they save, write, photograph or record in their WAKA goes to no AI company; saving works all the same. When an organizer has
WAKA read a talk's transcript, what somebody said aloud in that talk goes with it: this answer does not cover that. They can change it in Settings at any time. A no does not take back
what was already sent. `all` in `WAKA_ASK_AI_PRODUCTION` also asks people who only use the web. Taking it away and deploying makes
everything as it was before: the answers stay but are **not kept to**, so do not switch it off once anybody has said no. Tools run by hand
(`tools/embeddings`, `tools/eval`) keep to the answers only where `WAKA_ASK_AI` has the same value in their own environment. The development
server's name is `WAKA_ASK_AI_DEVELOPMENT`.

**To stop**, delete `APNS_KEY_P8_PRODUCTION` (for Android `FCM_SERVICE_ACCOUNT_JSON_PRODUCTION`)
and deploy. If a key may have got out,
delete it where it was made and make another.

## For whoever works on it

- A TestFlight build is `im.waka.app` and speaks to Apple's real service, also when it is only
  a test. What Xcode puts on a phone is `im.waka.app.dev` through Apple's sandbox. Crossed,
  Apple answers `BadDeviceToken` and that phone's token is forgotten until the app is opened.
- **The privacy policy's sentence on notices** ("we delete it when you turn notifications off")
  is true only once the app also forgets a phone that was offline, or switched off in its own
  settings. That is the commit "reach the server from the app, and forget a phone for sure",
  which stands ready beside pull request 1086. Not before it, and the founder decides the words.
- **Google's key does not fit where 1086 puts it.** All settings of the API function share 4 KB.
  Counted by names and usual lengths on 2026-12-31 it uses about 2.5 to 3.0 KB; Apple's key
  adds 0.35 KB and fits, Google's adds 2.4 KB and does not. It has to be linked to the function
  instead of set in its environment before `FCM_SERVICE_ACCOUNT_JSON_PRODUCTION` is saved.
- **When talks between people are turned on** (`WAKA_PEOPLE`), WAKA holds messages between
  people. Before the next app goes out, add `NSPrivacyCollectedDataTypeEmailsOrTextMessages`
  to `ios/App/App/PrivacyInfo.xcprivacy` and "Emails or Text Messages" to the privacy
  answers in App Store Connect, and answer the age questions about messages again.
- **A choice for later: somebody must say yes to each store build.** A GitHub environment
  `stores` with a reviewer would hold the store keys back until then. It is left out because
  a private repository on GitHub's free plan has no environments. Decide it once the plan is
  known.
