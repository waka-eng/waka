# The "Save to WAKA" Shortcut

Built once, by hand, in Apple's Shortcuts app; Apple lets nobody else sign one.
About ten minutes. **Not yet built, so none of the taps below have been run on
an iPhone.** The server side is tested (`share-door.db.test.ts`).

1. New shortcut, named **Save to WAKA** (Korean copy: **WAKA에 저장**).
2. Details → **Show in Share Sheet** on. Accept only: Images, URLs, Safari web pages, Text.
3. **Text**: leave it empty. Rename the result `Key`. Details → Setup → add an
   import question on this Text: "WAKA에서 만든 키를 붙여 넣어 주세요 / Paste your WAKA key".
4. **Choose from Menu**, prompt "누가 볼까요?": `나만` and `코호트에도`.
   Under `나만`: Text `me`. Under `코호트에도`: Text `cohort`.
   After the menu: **Set Variable** `To` to the menu result.
5. **Get Type of Shortcut Input**; **If** it is Image:
   - **Resize Image** Shortcut Input, longest edge 2048;
   - **Convert Image** to JPEG;
   - **Set Variable** `Body`.
   **Otherwise**: **Text** holding Shortcut Input; **Set Name** to `share.txt`; **Set Variable** `Body`.
6. **Get Contents of URL**: `https://waka.im/api/share-door?to=[To]`
   (`https://dev.waka.im/…` while testing). Method POST. Header `Authorization` =
   `Bearer [Key]`. Request Body: **File** = `Body`.
7. **Show Notification**: Contents of URL. The server answers in the person's language.
8. **Check that the Key text is empty**, then Share → Copy iCloud Link, and put
   it in `packages/web/src/lib/share-shortcut.ts`. The way to the install page
   appears in the week, under Save, once that ships.

A link that carries your own key would let anyone who has it save into your
account. If that happens: WAKA → Save from any app → Disconnect it.

## The gate (goal Phase 5)

On a physical iPhone, with `WAKA_COHORTS=1` on dev:

| Do this | See this |
| --- | --- |
| Screenshot a slide → Share → Save to WAKA → 나만 | "저장했어요. 나만 볼 수 있어요." |
| Open that save after a minute | its words have been read |
| Share a Safari page → 코호트에도 | it is in the Cohort place, under the talk on now |
| Share the same screenshot again | still one save |
| Disconnect, then share | it is refused, and nothing is saved |

## What the key can do

`waka_share_…` reaches `POST /api/share-door` and nothing else: it cannot read,
edit or delete, and cannot see the cohort. Up to 4 MB a request.
