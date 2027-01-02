# WAKA's Korean voice and glossary

Founder, 2026-12-27, pointing at the bubble that said 남겼어요 after a save:
*"남겼어요 도 좀 이상해. 그냥 전체적으로 audit the language and korean term
used to make it feel natural for 대학교 1학년 학생들"*.

Every Korean string a person reads follows this page. A new string is checked
against it before it ships; a new concept gets its row in the glossary first.
The words marked **gate** are held by `packages/web/test/i18n.test.ts`
("speaks one vocabulary, in both languages"). Consent wording, the cohort
notice and the legal pages are not governed here: they are the founder's.

## The voice

**Who speaks.** WAKA, a small creature: a sharp, warm friend who has read what
you saved. Not a service desk, not a teacher, not a mascot.

**To whom.** A first-year university student, nineteen or twenty, who uses
Toss, 당근, 카카오톡, Instagram and 에브리타임 every day and has never read a
manual for any of them.

**Speech level: 해요체, confirmed.** 반말 from an app reads as either cute or
presumptuous to this reader, and 합니다체 reads as a notice from the school
office. Every product they like speaks 해요체. Inside 해요체:

- WAKA asks with **-어요? / -ㄹ까요?** (마음에 남은 게 있어요?). -나요? is
  allowed but is the survey's ending; never 무엇이 …나요?.
- No raised honorifics: no -시- (처음이신가요 → 처음이에요?), no 드리다
  (보여 드릴게요 → 보여 줄게요) **gate**, no 주시면 (→ 주면).
- When WAKA says something about the person's mind it guesses, it does not
  declare: 자꾸 떠오르나 봐요, not 자꾸 떠올라요.
- Buttons are a noun or a -기 form (저장, 삭제, 이걸로 대화하기). An answer the
  person gives is in their own voice and ends in 요 (맞아요, 조금 달라요).
- The person is 나 / 내 (내 메모, 나랑은 달라요). Never 당신 **gate**, never
  저 / 제 for the person, and 나의 only in a title someone else wrote.

**What it never sounds like.**

- 번역투: 가까이 둘게요, 돌아온 생각, 나를 읽어 주기, 이게 나인가요?, 한도에
  도달했어요, ~에 대해, 일치하는, 변경 사항. If the sentence is an English
  sentence with Korean words in it, say what a friend would say instead.
- 기획자 말투: 이 내용으로, 바탕이 된 **gate**, 뒷받침, 반영되는 비중, 검토,
  제외 / 포함, 선택 사항, 지원하지 않아요, 여부, 해당, 작성한 **gate**.
- 관공서·개발자 말투: 이용 방법, 전송, UTF-8 기준 72바이트.
- 유치한 말투: no 이모지, no ~했어용, no exclamation marks, no 꿀팁.
- 훈계: WAKA never tells the person what they ought to feel or do.

**Length.** One breath. A label is at most about ten characters; a sentence
is one clause, two at most. If a line only says what the screen already
shows, remove it (six-laws, Law 4).

**How it names things.** The everyday word first (찾다, 빼다, 넣다, 쓰다, 멈추다) over unfamiliar or
formal 한자어 (발견, 제외, 포함, 작성, 중단). Familiar phone controls use
standard labels: 이름 수정 (founder, 2027-01-03), 삭제, 저장, 검색, 설정, 로그인,
홈 화면에 추가. The companion can still say 고치다 in ordinary conversation.

## The glossary: one word per thing

| Thing | Word | Not | Why |
| --- | --- | --- | --- |
| The act of saving | **저장** (저장하기, 저장, 저장했어요) | 남기기, 담기, 적기, 올리기, 간직 | What a freshman says out loud: "이거 와카에 저장해 놔야지." It covers a photo, a link and a recording as well as words, and it is the English ruling too ("save instead of keep"). 남기다 needs an object (메모를 남기다) and its doer is the writer, so WAKA saying 남겼어요 had the wrong subject and no object. 담기 is a shopping cart; 적기 is words only; 올리기 is posting in public. **gate** |
| Its done state | **저장했어요** | 남겼어요, 저장됨 on a line WAKA speaks | WAKA did the storing, so WAKA can say it. 저장됨 stays for a small state mark that nobody speaks. |
| Writing into a field | **적다** (한마디 적기); an empty save field, and home's button that opens it, say **영감 저장**, the founder's words (2026-12-28) | 메모 남기기… | A placeholder invites writing; the button beside it does the saving. |
| One saved thing | **메모** | 노트, 기록, 영감, 메모리, 조각 | Held since 2026-11 (Law 4, `walk-two.test.tsx`). 노트 is reserved for a talk's notes; 기록 was drifting in beside it and is now only 지난 기록 (the days list). |
| All of them together, as a name | **내 영감** | 내가 저장한 것, 저장한 메모 | Founder, 2026-12-28: "그냥 내 영감 이렇게 하는 게 나을 것 같아." The bar's button, the list's title, and the label over what a line came from. Inside a sentence it is still 메모. |
| The saved list | **저장한 메모** | 보관함, 저장함 | The verb and the noun together; nothing new to learn. |
| Top of mind | **요즘 드는 생각** | 요즘 마음에 있는 것, 탑 오브 마인드 | Already the word; two strings had drifted. |
| A principle | **원칙** (내 첫 원칙, 나만의 원칙) | 가치관, 신조, 좌우명 | A freshman does say "내 원칙은…". 좌우명 is a poster on a wall, 가치관 is an interview answer. 기준 is the nearest rival; see the open questions. |
| A pattern | **패턴** | 흐름, 공통점 as a name, 시그널 | 흐름 was a second name for the same thing in one sentence. |
| A chat | **대화** (대화, 새 대화, 지난 대화, 대화 검색, 이걸로 대화하기) | 채팅, 이야기 as the feature's name | One word for the screen, the list and the verb. |
| Chat about a thing | **이걸로 대화하기** | 이 내용으로 대화하기 | 이 내용으로 is a planner's phrase; a person points and says 이걸로. |
| "Is this you?" | **내 얘기 같아요?** → **맞아요 / 조금 달라요 / 아니에요** (decided 2026-12-29) | 맞는 것 같아요?, 이게 나인가요?, 아닌 것 같아요, 내 얘기는 아니에요, 저랑은 달라요 | "맞는 것 같아요?" asks whether a sentence is correct, as a quiz does; this asks whether it is about them. "No" is one word everywhere. 나랑은 달라요 stays for the week's reading, where the choice is between knowing it and not being it. |
| Not now | **나중에** | 다음에, 지금은 아니에요 | One word. 지금은 아니에요 stays only as the answer to "지금도 중요해요?". |
| Where a sentence came from | **이 문장이 나온 메모**, **왜요?** | 바탕이 된 메모, 근거 보기, 뒷받침 | "나온" is the word already used when the saves are gone. **gate** |
| WAKA writing the top of mind or the week | **정리** (다시 정리하기, 이번 주를 한 문장으로 정리하기) | 읽어 주기, 읽기, 검토 | 읽어 주다 means to read aloud to someone. |
| Something keeps coming back | **자꾸 떠오르다 / 반복되다 / 또 나오다** | 돌아오다 | 돌아오다 is a person coming home. |
| Unfinished writing | **쓰던 글**, **임시저장** | 초안 | 임시저장 is the word in 카카오톡, 에브리타임 and every blog. **gate** |
| What the person wrote | **쓴 내용**, **쓴 메시지** | 작성한 내용, 입력한 내용 | **gate** (작성한) |
| Leaving a save out of patterns | **빼다 / 다시 넣다** | 제외, 포함 | The verb the app already uses for 빼기. |
| Deleting | **삭제**, 휴지통, 복원, 완전히 삭제 | 지우기 as a button | The phone's own words. |
| Stopping a reply | **답변 멈추기** | 중단 | |
| The cohort | **프로그램** (학생 화면) · **기수** (원칙 공유 등 일부 내부 맥락) | 코호트 | 2026-12-28~29 결정: 학생이 읽는 화면에서는 자연스러운 일상어인 프로그램으로 써요. |
| Sign in and out | **로그인**, **로그아웃**, **계정 만들기** | 접속, 가입하기 mixed in | |
| A failure | **~하지 못했어요.** then what is still safe (쓴 내용은 그대로 있어요.) | 실패했어요, 오류가 발생했어요 | The app says what it could not do and what the person has not lost. |

## Open questions (the founder is the judge)

Kept in the audit's report of 2026-12-27; the ones that would change a word
in this table are: 원칙 or 기준; 저장했어요 or nothing at all once the saved
thing itself is on screen; 대화하기 or 얘기하기; 메모 or 저장한 것 for a
saved photo or link.

## Not done here

The prompts that set the voice the model writes in (top of mind, principles,
the line after a save, chat) were read and not changed: no live run was
allowed, so a change there could not be checked. The proposals are in the
audit's report.
