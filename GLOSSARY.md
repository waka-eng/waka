# WAKA GLOSSARY — one skeleton, three dialects

Every name in WAKA follows this document. A new concept gets its row here
before it gets a name anywhere else.

> **Language ruling: the product speaks English and Korean** (founder,
> 2026-08-31, reversing the English-only ruling of 2026-08-22; see
> `packages/web/src/lib/i18n/index.ts`). Every UI name below has an English
> and a Korean form, and every new string ships in both catalogs in the same
> diff (goal `the-week-comes-home`, 2026-12-23). The world's source remains
> `docs/craft/revamp-stars-and-roots.md`: stars, roots, seasons, doors.
>
> **Korean voice and words: `docs/korean-voice.md`** (founder, 2026-12-27).
> Every Korean string follows it: who speaks, the speech level, and one
> everyday word per thing (저장, 메모, 요즘 드는 생각, 원칙, 대화, 나중에).

## Principles

1. **One universe of metaphor.** WAKA's universe is the field and the sky.
   Stars, roots, seasons, campfire, doors, dusk — everything comes from
   there. Never mix in another world's metaphors (vaults, ink, receipts).
2. **Names only for what the user touches.** Internal behavior (e.g.
   latest-fact-wins) stays nameless — "quiet correctness." Too many coined
   words make a riddle, not a poem.
3. **Dialect boundary.** Data & API = boring infrastructure English / UI =
   WAKA world-language (English) + a plain line / sales & docs =
   infrastructure English. The three are different names for the same
   mechanism.
4. **The mom test.** Every metaphor must be explainable in one hover/tap
   line. The "plain line" column below is that line.

## Translation table

| Concept (mechanism) | Data & API (English, boring) | UI (world-language) | UI plain line | Docs & sales (en) | Status |
|---|---|---|---|---|---|
| Application-authored conversation context | `conversations.opening` descriptor | Opening | The question or saved material this chat began from | Conversation opening ([contract](docs/data-model.md#application-authored-conversation-opening)) | **today** |
| Introduction between two consenting people | `introduction_consents`, `introductions`, `introduction_followups`, `/api/introductions`, job `match_introductions` (flag `WAKA_INTRODUCTIONS=1`) | Introduction | Someone else holds one of your principles. Only principles are compared, never your saves | Principle overlap introductions (double blind, opt in, no names) | **today** (flagged off by default) |
| People who find each other, and their chats | `people_*` tables, `/api/people` (flag `WAKA_PEOPLE=1`) | (no screen yet) | Someone with a similar top of mind; both say yes, then you can talk | Double-blind matching on top of mind, people chats, group links | **today** (off by default, no screen) |
| User-locked sentence | `locked: boolean`, `locked_at` | **star** | your own words — WAKA will not rewrite them | User-locked immutable statement (immutable override) | **today** |
| Evidence links | `sources: SourceRef[]` — `record_id`, `excerpt`, `linked_at` | **roots** | the memories this signal grew from | Provenance (evidence links) | **today** |
| Version keeping | `versions[]` (soft-invalidate, never delete) | **seasons** | who you were last season — kept, never erased | Version history (invalidate-don't-delete) | reserved |
| Shared space | `space`, `membership` | **campfire** | a memory you tend together | Governed shared spaces | reserved |
| Access control | `permissions` | **door** | you decide whose door opens | Access control | reserved |
| A person's memory owner | `profiles.type = human` | Personal profile | your profile owns your personal memory | Human profile | **today** |
| The application's single companion | No separate memory owner | WAKA | helps you keep and think with your own memory | WAKA companion | **today** |
| A retained external agent's memory owner | `profiles.type = agent` | No selection or management surface | retained separately; never merged into your memory | Legacy agent profile | retained; new creation retired |
| A device or MCP client's access | `sessions.profile_id` | Connection | a connection acting as one profile; disconnecting preserves its memory | Profile-bound session | **today** |
| An agent's standing credential | `agent_keys` | API key | access to one agent's memory until you revoke it | Agent API key | **today** |
| A person's limited standing credential | `keeper_keys` | Personal API key | read your memory and add inspirations to My profile until you revoke it | Personal API key | **today** |
| Native single-use sign-in handoff | `mobile_login_codes` | No new public name | finish signing in to your personal account | M2 implementation |
| Decay / retirement | `dormant_at` | **setting** | a signal long unused sets like dusk | Decay / retirement policy | reserved |
| Suppression (owner-refused pattern) | `dismissed_at`, `suppressions` — `anchor_signal_id`, `candidate_statement` | **refused ground** | WAKA will also set aside rewordings of this pattern | Suppression record (logged, reversible, deletes nothing) | **today** |
| Ratified standing (per cited ground) | `citedSignals[].answered` (computed from feedback + locks, never stored) | **agreed light** | what you have answered holds full ink; what only WAKA thinks sits dim | Ratified provenance standing | **today** |
| Activity narration (view of records) | `GET /api/weather` — told sentences derived from stored rows only | **the weather** | what the loop did, told as days — never a number, never a ping | Derived activity narration (no stored summaries) | **today** |
| Suppression log surface | `weather.antechamber[]` — refused candidates + anchors | **the antechamber** | the dim place where what was read but not kept still stands | Suppression log view (delta surface) | **today** |
| Decision attribution | `decision_trace` (jsonb: the save ids read, the rule or prompt version, the model, and for anything shown to another person proof that every input was visible to them) | **roots of a choice** · Why? / 왜? | which memories this choice came from | Attribution / decision audit | reserved; first used by the cohort agents (goal `the-week-comes-home`) |

## Cohort vocabulary approved 2026-12-23 (goal `the-week-comes-home`)

Planned names for a program cohort, its moments and what follows the week.
None is shipped yet; everything below sits behind `WAKA_COHORTS=1` when it
lands. UI names are given in English and Korean; the founder may replace the
Korean word for a cohort.

| Concept | Data or API name | UI (en / ko) | Plain line | Status |
| --- | --- | --- | --- | --- |
| The students of one program, joined by one link | `groups.kind = 'cohort'` (a kind of group, not a new table) | Cohort / 코호트 | the people who lived the same week | planned |
| One talk, visit or coffee chat of the week, with a time window | `group_moments` | Moment / 순간 | the talk or visit this was kept during | planned |
| One save its owner put in their cohort | `group_inspirations` (per save, optional `group_moment_id`). **Not** `inspirations.visibility = 'public'`, a room-era flag no surface reads | In the cohort / 함께 보기 | your classmates see this one, with your name | planned |
| One principle its owner put in their cohort | `group_principles` (per principle, bound to `statement_revision`, with its own consent version). Behind `WAKA_SHARED_PRINCIPLES=1` as well as `WAKA_COHORTS=1` | Share with your cohort / 기수에 공유하기 | classmates who shared one too see this sentence, what it wins over, and your name | built, flags off |
| A student's consent to the cohort's notice | `group_consents` (notice version, locale, accepted, withdrawn) | Join / 참여하기 | what is kept, who sees what, how to leave and erase | planned |
| A talk's notes | `notes` — never an inspiration, never read by derivation, embeddings or any prompt | Note / 노트 | your notes from this talk, for you | planned |
| A line of a note marked as moving | `inspiration_note_origins` — the mark *is* an inspiration, with its origin | Marked / 표시함 | this line moved you | planned |
| A small group that meets in Korea after the week | `groups.kind = 'pod'`, `parent_group_id` → its cohort; made only by approving a proposal | Pod / 팟 | a few people who kept the same things | planned |
| A proposed pod, before a person approves it | `pod_proposals` (members, one line, `decision_trace`) | (organizer console only) | a suggestion the organizer reviews | planned |
| One small challenge a week | `steps` | A step / 한 걸음 · Done / 했어요 · Not for me / 나랑은 안 맞아요 | one thing to do this week, from what you kept | planned |
| Whether a reading told the person something new | `feedback.novelty` (`knew`, `new`), asked only after True or Partly | I knew this / 알고 있었어요 · I hadn't seen this / 몰랐어요 | was this new to you | planned |

## Broadcast list vocabulary approved 2026-12-29 (goal `broadcast-lists`)

Cohort-scoped shared lists published by an organizer or a WAKA admin, plus the multi-cohort `Together / 함께` door and per-subject program pages.

| Concept | Data or API name | UI (en / ko) | Plain line | Status |
| --- | --- | --- | --- | --- |
| The program door on Home | `/together/c/:groupId` (1 program) or `/together` (2+ programs) | Program name (1) · Together / 함께 (2+) | opens your program directly, or lists your programs when in more than one | in progress |
| A curated list of quotes or links published to a cohort | `broadcast_lists`, `/api/lists`, `/api/admin/cohorts`, `/api/groups/:groupId/lists` | Shared list / 공유 모음 | a list of lines or links you can save into your own WAKA (`목록` names the List reading view) | in progress |
| One quote or link inside a published list | `broadcast_items` | Item / 항목 | one quote or link you can save privately | in progress |
| A person's private save created from a list item | `broadcast_item_saves`, `inspirations.arrived_via = 'list'` | Saved / 저장했어요 · Add a line / 한마디 적기 | saved privately to your own WAKA | in progress |
| Whether a person has opened a list or dismissed its Home cue | `broadcast_list_reads` | (warm light dot; no label) | clears the light dot once opened | in progress |
| Taking a published list out of the active feed without touching saves (and restoring it) | `broadcast_lists.status = 'archived'` | Take down / 내리기 · Put back / 다시 올리기 | hides the list from readers until put back; saved items stay yours | in progress |
| Daily account activity ledger for aggregate retention | `account_activity_days` | No public name | records active day per account for aggregate retention only | in progress |

## Personal capture vocabulary approved 2026 10 02

The personal experience contract adds the following plain-language concepts.
These are approved names; rows marked planned do not claim shipped storage or UI.

| Concept | Data or API name | UI | Plain line | Status |
| --- | --- | --- | --- | --- |
| Recorded audio attachment | `audio` | Recording | what you recorded | implemented; deployment pending |
| Machine transcript of recorded audio | `audio_transcription` | Transcript | what was heard in this recording | implemented; deployment pending |
| A person's correction of the transcript | `transcript_correction` | Edit transcript | correct what was heard without replacing the recording | implemented; deployment pending |
| One private review of an inspiration | `review_session` | Review | revisit one thing you kept | one-at-a-time reflection and removal implemented locally; historical multi-source sessions retained |
| One source and progress marker in a review | `review_item` | Review item | your place in the review, not a verdict | implemented; deployment pending |
| Validated private archive summary read | `inspiration_snapshot` | No new public name | a read optimization, not a memory artifact | in implementation; material revisions remain canonical |
| Internal raw text search projection | `inspirations.text_search_vector`, `text_search_vector_policy` | No new public name | faster matching of current source text, not another memory or revision | implemented locally; migration/backfill delivery pending; historical rows retain fallback matching |
| One authored answer in a review | `review_answer` | Your thought | one answer, with the inspirations it refers to | implemented; deployment pending |
| A signal supported by a review answer | `signal_review_evidence` | From your review | your words from a review that support this | in implementation |
| A conversation using the profile's memory | `conversation` | Talk with WAKA | think through a question with your own experiences | implemented; replies opt-in, off by default |
| One authored message in a private conversation | `conversation_message` | Message | your words, separate from WAKA's reply | implemented; replies opt-in, off by default |
| A deliberately saved thought's chat provenance | `inspiration_conversation_origin` | From your conversation / Your takeaway from WAKA | your words or a suggestion you rewrote and adopted | implemented locally |
| A user message correcting an earlier reply | `corrects_message_id` | Correct reply | tell WAKA what to understand differently without changing a Principle | implemented |
| Exported rendering of selected principle wording | `principle_artifact` | Share a principle | choose the words that leave WAKA | planned |
| A sentence of the person's own, picked from their work, waiting to be kept | `harvest_candidates` | Picked from your work | something you said that might be worth keeping | implemented locally 2026-10-15 |
| Why a picked sentence was not kept | `harvest_candidates.reason` (+ `reason_note` for `other`) | Why not? | not mine, already kept, private, too small, cut wrong, or something else in the person's own words | implemented locally 2026-10-15 |

See [the capture foundation contract](docs/plans/2026-10-02-capture-foundation-contract.md).

## Words banned from the UI

lock, locked, provenance, source (as jargon), version, audit, history.
Exception: legal notices in settings, developer-facing docs. Every exception
carries a comment saying why.

---

*Repo footnote: the "Data & API" column is the destination shape and may
differ from this repo's current canon identifiers (e.g. lock exists as a
`lockedAt` timestamp, evidence links as the `signal_evidence` M:N table).
Where canon and this table disagree, `docs/data-model.md` wins — the table is
the truth of the dialect boundary and the UI language; the schema's truth is
the canon.*
