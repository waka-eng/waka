# WAKA GLOSSARY — one skeleton, three dialects

Every name in WAKA follows this document. A new concept gets its row here
before it gets a name anywhere else.

> **Language: English and Korean.** The 2026-08-22 ruling that the product
> speaks English only was reversed on 2026-08-31; the Korean catalog
> (`packages/web/src/lib/i18n/messages/ko-KR.json`) is complete and Korean
> shipped to production in #532 (2026-11-25). Every new UI string lands in
> `en-US.json` and `ko-KR.json` in the same diff. Data and API names stay
> infrastructure English. The world's metaphors still come from
> `docs/craft/revamp-stars-and-roots.md`.

## Principles

1. **One universe of metaphor.** WAKA's universe is the field and the sky.
   Stars, roots, seasons, campfire, doors, dusk — everything comes from
   there. Never mix in another world's metaphors (vaults, ink, receipts).
2. **Names only for what the user touches.** Internal behavior (e.g.
   latest-fact-wins) stays nameless — "quiet correctness." Too many coined
   words make a riddle, not a poem.
3. **Dialect boundary.** Data & API = boring infrastructure English / UI =
   WAKA world-language (English and Korean) + a plain line / sales & docs =
   infrastructure English. The three are different names for the same
   mechanism.
4. **The mom test.** Every metaphor must be explainable in one hover/tap
   line. The "plain line" column below is that line.

## Translation table

| Concept (mechanism) | Data & API (English, boring) | UI (world-language) | UI plain line | Docs & sales (en) | Status |
|---|---|---|---|---|---|
| Application-authored conversation context | `conversations.opening` descriptor | Opening | The question or saved material this chat began from | Conversation opening ([contract](docs/data-model.md#application-authored-conversation-opening)) | **today** |
| Introduction between two consenting people | `introduction_consents`, `introductions`, `introduction_followups`, `/api/introductions`, job `match_introductions` (flag `WAKA_INTRODUCTIONS=1`) | Introduction | Someone else holds one of your principles. Only principles are compared, never your saves | Principle overlap introductions (double blind, opt in, no names) | **today** (flagged off by default) |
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
| Decision attribution | `decision_trace` (jsonb on each agent proposal) | **roots of a choice**; on the cohort surfaces, Why? / 왜? | which memories this choice came from | Attribution / decision audit | reserved; first use in the cohort agents (below) |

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

## Cohort vocabulary (the week comes home, 2026-12-23)

Names for [`docs/goals/the-week-comes-home.md`](docs/goals/the-week-comes-home.md),
added before any code uses them. Everything here ships behind `WAKA_COHORTS=1`
and is **planned** until its task group lands. Korean UI words are drafts the
founder confirms; the Korean for *cohort* is the founder's pick.

| Concept | Data and API | UI (en / ko) | Plain line | Status |
| --- | --- | --- | --- | --- |
| The students of one program week | `groups.kind = 'cohort'` (a kind of group, not a new table) | Cohort / 코호트 (founder picks the Korean word) | the people who lived this week with you | planned |
| A talk, visit or coffee chat of the week | `group_moments` (with a time window) | Moment / 순간 | one part of the week; saves gather around it | planned |
| Putting one save in the cohort | `group_inspirations` (per save, per group) | In the cohort / 함께 보기 | classmates in this cohort can see this save, with your name | planned. **Not** `inspirations.visibility = 'public'` |
| A cohort member's yes to the notice | `group_consents` (`notice_version`, `locale`) | (the join screen) | what is kept, who sees what, how to leave and erase | planned |
| A talk's notes | `notes` | Note / 노트 | your notes from this moment; private, never read by WAKA | planned. Not an inspiration; never feeds derivation, matching or any prompt |
| A marked line in a note | `inspiration_note_origins` | Marked / 표시함 | this line moved you, so it is kept | planned. The mark *is* an inspiration, with its origin |
| A small group that meets in Korea | `groups.kind = 'pod'`, `parent_group_id` | Pod / 팟 | a few classmates moved by the same things | planned. Made only by a person approving a proposal |
| A proposed pod | `pod_proposals` | (organizer console only) | — | planned. Carries `decision_trace` |
| One small challenge | `steps` | A step / 한 걸음 | one thing to do this week; Done / Not for me | planned |
| Why an agent proposed something | `decision_trace` | Why? / 왜? | the saves and rule this came from | planned (see the row above) |
| Whether a reading told you something new | `feedback.novelty` (`knew`, `new`) | I knew this / I hadn't seen this | asked only after True or Partly | planned |

A cohort is **not** a room. Rooms (`groups` rows from before 2026-10-15, now
`kind = 'room'`) stay retired with their engine; a cohort has no mind, no
signals and no top of mind of its own.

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
