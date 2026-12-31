# The four-layer data model

**Status: canonical.** Decided 2026-08-15, revised same day to make
**profiles** first-class (owner + assistant review of the waka/waka-mcp
integration); **amended 2026-08-18 to add the fourth layer, principles**
(goal: `goals/principles.md`). This document is the vocabulary of record
for WAKA's data system. When code and this document disagree, the code is wrong — either
fix the code or amend this document first. New concepts land here before
they land in a schema.

Breaking changes are currently acceptable: no backward compatibility, no
legacy aliases. One name per concept, everywhere — DB, code identifiers,
API surface, MCP tools.

This document covers *what the layers are*. The generation mechanics —
exactly how signals are derived from inspirations and the top of mind from
signals, with every threshold — live in [generation.md](generation.md),
whose numbers are machine-checked against the implementation in CI.

---

## Accounts and profiles

Operational telemetry is separate from the memory model. Monitoring delivery
intents contain only a fixed production alarm name, state, timestamp and delivery
lease/status. A separate fixed probe key holds availability/cooldown timestamps
and a lease, with no account identifiers; neither owns or copies profile memory. Browser analytics may send
only allowlisted anonymous screen/error categories. Account/profile identifiers,
capture/chat text, link/page URLs, arbitrary exceptions and stacks are excluded.
These records cannot become evidence for any memory layer or cross a legacy
profile boundary. See [the monitoring privacy boundary](operations/monitoring.md).

An **account** is the auth identity: one login (email/Google), one person.

`signup_admissions` is bounded authentication infrastructure, not memory or
feedback. Before creating an account, enabled signup admission claims a unique
human-challenge token digest and nonce, then consumes one short-lived grant with
the account and human-profile transaction. It stores no raw challenge, Google
claims, email, password or IP. Reservation counts survive account deletion;
rejected/unknown attempts are not free retries. Its stage-database counts are
abuse bounds, not a monetary limit. Existing sign-in and verified-account recovery
do not depend on challenge readiness. Global capacity can temporarily refuse
legitimate new users during attack; ingress/DDoS protection remains separate.

A row can also say which **program's join link** the person came with
(`invited_to`, the program's id and nothing about the person; no foreign key, so
erasing a program gives no places back). Such rows are counted apart from
everybody's hour: 180 new accounts in any seven days for one program, and none
once 180 people are in it (`PROGRAM_PLACES`, `lib/signup-admission.ts`). The code
is read from the page they return to (`lib/program-invite.ts`). No network
address opens anything.


A **profile** is the unit that owns memory. Every profile — human or
agent — owns a full four-layer stack: inspirations → signals → top of
mind → principles. There is exactly one top of mind **per profile**;
principles are a growing set per profile.

- Each account has one **human profile**: the person's own memory.
- Existing accounts can retain **agent profiles**: separate stacks that
  external agents used as their own memory. These are retained records, not
  additional companions available in the application. New agent-profile
  creation is retired; no existing profile is deleted or merged.
- The human is admin of every profile in their account: they can see and
  edit everything, including an agent profile's memory.

Agent separation is **structural, not a lens**: an agent's own memory
lives in its own profile, not as filtered views over the human's data.
(The earlier lens-board design is superseded by this.)

### One WAKA companion (owner ruling, 2026-11-10)

The application has one companion, **WAKA**. The companion is the interface
that helps the person keep, revisit and discuss their memory; it is not the
human profile and does not acquire ownership of that memory. New application
conversations use the human profile's memory. There is no agent roster,
profile switcher, agent management page or choice of agent memory in the app.

Compatibility is deterministic and preserves ownership: an old application
link naming any agent profile opens the signed-in person's own Home instead.
It never selects the first agent, moves captures or adopts an agent's draft.
Existing agent profiles, their four-layer stacks, locked wording, conversations,
keys and sessions remain intact under their original profile IDs. Explicit
legacy API access remains subject to the existing access matrix; owner-authorized export can name an owned legacy profile with `?profile=<id>`;
the default export still contains only the human profile. Previously created conversations keep
their original memory bindings and messages. No automatic migration or merge
is performed. New connection consent offers the human memory only; existing
profile-bound credentials retain their original isolation and can be revoked.

Browser drafts and the remembered capture visibility choice are scoped to
both account and profile. Changing identity discards the previous identity's
in-memory page state and ignores its late responses. Unattributed legacy
device drafts remain unassigned; a new sign-in must not silently claim or
display them. Completed reflections remain server-owned inspiration detail,
while unfinished drafts belong only to their authenticated storage scope.
An unfinished re-recording keeps the existing clip and a separate owned
`recordingCandidate` in the local draft. It is not a second inspiration or a
second uploaded attachment. Choosing a clip atomically replaces or discards
the candidate; only the chosen recording enters the immutable save manifest.

The human profile's language setting also updates its owned agent profiles and
queues a separate reading refresh for each changed profile. Agent credentials
can change only their own language. Generation still preserves locked human wording.

### Archive summary snapshots

Personal archive summary snapshots are an in-memory read optimization, not a
memory layer or generation input. `GET /api/inspirations/snapshot` authorizes
the target profile exactly like archive reads and returns a fingerprint of the
exact total and newest 2,000 source identity/personal-material-revision pairs
from one repeatable-read snapshot. It returns no raw words or evidence. A
missing material revision refuses cache reuse. Summary DTOs carry the same
`materialRevision`; no second revision counter is introduced.

The `inspiration-snapshot-v1` digest binds profile, total, wire order and
material revisions, never a Top of Mind/generation revision alone: uncited
originals can change without affecting that generation fence. Browser caches
are bounded, account/profile-scoped and memory-only, revalidated before reuse,
and cleared on identity changes and attempted source mutations, including lost
write responses. Full originals are fetched again when opened. Cached wording
is never proof of current machine evidence, authorization or public sharing.

Signal lists may opt into `include=inspirations` to receive current supporting
`inspirationIds` from the already-validated support edges. This is identity-only
metadata for private human/agent profiles, never quotes, reasons or group
members' source identities. Group profiles omit it. It lets the field preserve
its relationships without fetching every signal's full evidence; the visible
reading's full roots are fetched and validated separately.

### Archive search

The web archive requests 50 summaries at a time and follows the cursor only
when more are requested. An optional `includeCategories=true` list query
returns the target profile's category names independently of the current page.
Category names never include another profile's material.

Search-result previews may be remembered in memory for the mounted account
and profile (up to three queries of 500 rows each). They render immediately
on return while their loaded pages refresh. They are display state, never
current evidence: opening an inspiration still reads its full original.
Source-write attempts invalidate reuse; account changes discard the owning
view objects. An authorization failure clears remembered results; an ordinary
refresh failure explicitly labels the previous results and offers Retry.

Archive search matches the requested profile's original text, non-skipped
saved answers and current effective attachment material. A corrected recording
replaces its machine transcript. Storage object URLs are not searchable words;
original link URLs remain searchable. Matching never broadens profile access.
An optional exact category filter applies before counting and pagination, so
searching within a category includes older matching originals as well.

`inspirations.text_search_vector` is an internal projection of that row's raw
text, with `text_search_vector_policy` identifying the parser policy. Policy 1
is PostgreSQL `to_tsvector('simple', text)`. It is not a memory layer, a second
source identifier, a material revision or evidence. No vector is exposed in a
summary/detail DTO, shared to a group or fed to generation as source wording.

A database trigger synchronizes the projection on insert and text writes in
the same transaction. Old rows may have no projection; an unsupported policy
also refuses reuse. Both cases fall back to matching current raw text rather
than omitting an original. Reflection/media candidates are read from current
owned child rows, not cached into this raw-text projection, so their edits,
removal, pending enrichment and transcript corrections take effect directly.

The additive migration leaves historical vectors empty instead of rewriting
the archive under a long migration lock. An explicit operator command fills
them in bounded, resumable batches against a verified local/dev target.
Backfill changes only search metadata: it must not advance material/generation
revisions, queue model work, rewrite human words or change generation policy.
There is no repair work on reads. Source removal removes its projection with
the original row. Keyset cursors retain PostgreSQL timestamp precision so
captures sharing a microsecond timestamp do not disappear between pages.

### Credentials bind to a profile

Native consumer sign-in acts as the account's human profile, never an agent.
`mobile_login_codes` is transient authentication infrastructure, not a memory
layer. It stores a SHA-256 code hash, the authorized human profile, exact app
identity, S256 PKCE challenge, a hash of the app's state and a two-minute expiry.
Exchange atomically consumes only a valid matching code and creates its human
session in the same transaction. Reusable session credentials never appear in
callback URLs. Google browser identity resolution remains shared with web
sign-in; the mobile handoff does not use the CLI's profile-selection flow.

Every session acts *as* exactly one profile:

- The browser session acts as the human profile (admin over the account).
- New CLI/MCP login consent binds to the **human profile**. Existing
  agent-bound credentials retain their exact profile binding; they are never
  silently changed into human credentials. Audit and revocation stay per-profile.

### What an agent session may do

A session bound to an agent profile gets (isolation ruling, 2026-10-22):

MCP connections use separate credential directories and an expected profile ID.
Login with a requested profile must bind exactly that profile, never silently
fall back to the human profile or another agent. The client verifies the actual
session profile before accessing memory; server authorization enforces the same
boundary even for direct requests. Historical read grants do not widen it.

| Target | Allowed |
|---|---|
| Its own agent profile | Full read/write: capture, curate signals, edit its top of mind, declare and curate its own principles |
| The account's human profile | No access: an agent connection reads and writes only its bound profile |
| A sibling agent's profile | No access, including when an older `agent_read_grants` row exists |
| Other accounts | Nothing |

The human-profile session can do everything in every profile of the
account. Enforcement is server-side, keyed off the session's bound
profile — this is the concrete shape of the CLI-session scoping planned in
the auth-hardening track.

### What a keeper-key session may do

The one exception to "the human session is the account's admin": a session
resolved from a **keeper key** (below) is bound to the human profile but
carries `keyScoped` and a persisted `access` capability: `read_capture`
(the compatible default for existing keys) or `read_only`. New read-only keys
use the disjoint `waka_readonly_` + 48-hex format so older authentication rejects
them instead of silently granting capture on code rollback. The prefix and stored
capability must agree; legacy `waka_keeper_` keys remain read_capture. Both read only
their own profile; only `read_capture` may capture inspirations or submit
harvest proposals. `read_only` denies those writes at authentication and
the access matrix, including direct HTTP requests. Keep an inspiration; read the four
layers; nothing else. No curation (an inspiration kept through the key is
edited at a browser), no other profiles (not even the account's own
agents), no account decisions (`humanSessionsOnly` refuses it). The scope
is enforced twice, deliberately: a positive route allowlist at the
`requireAuth` chokepoint (`keeperKeyMayPass`), and the `keyScoped` branch
of the access matrix underneath — a standing credential in a config file
on disk must not be the account's admin, however it is presented.

A third capability, `share` (goal `the-week-comes-home`, plan G2, 2026-12-24),
is narrower than both: a `waka_share_` + 48-hex key held by the phone's share
sheet reaches `POST /api/share-door` and nothing else. It sends one picture or
some words in as a private save of its holder, always, whatever the address
says (2026-12-29; `?to=cohort` could show it to their program). It reads nothing. Anybody with an account can make one
(2026-12-29); it was possible only while cohorts were on. At most sixty saves an
hour come in by it, sent together or not, and one dated line of a chat in somebody
else's name is enough to refuse it. Signing out does not end the key; its page in Settings says so.

A keeper key can identify and verify its own binding through
`GET /api/auth/me`, `GET /api/profiles` (self only) and
`POST /api/auth/cli/verify` (matching profile only). These exact endpoints
support MCP setup; they cannot start a login, mint credentials or administer
profiles. Account and sibling memory remain inaccessible.

Read-only means no memory mutation, not no bookkeeping or spend. Identity
verification/last-used metadata and consultation receipts are still recorded.
Semantic recall reserves at most ten embedding attempts per minute and sixty
per hour per account, before dispatch, with one bounded attempt and no provider
fallback/retry. Empty eligible vector sets spend nothing; provider failure is
explicitly unavailable, never an invented match or semantic score.
MCP `WAKA_MCP_MODE=read_only` additionally hides and refuses capture tools;
this client mode does not replace a server-issued `read_only` credential.

Settings exposes these personal credentials under **My profile · MCP**, with
creation, one-time secret display, setup and revocation. Setup pins the human
profile and uses its keeper key, not an account-admin browser session. Direct
MCP captures then belong to the person's stack; existing agent connections
remain bound to their own stacks. Choosing `source: app` alone never changes
the destination profile.

Since 2026-10-15 the key has one more verb: it may **propose** sentences to
the harvest basket (`POST /api/harvest`, below). Proposing is not deciding:
reading the basket, keeping and letting go are `humanSessionsOnly`, so a
key's own collector never approves what it gathered.

---

## Private conversation foundation

A `conversation` belongs to one profile, outside the four memory layers. Its
`conversation_messages` are ordered, immutable messages with explicit user or
assistant authorship. Sending a message does not create an inspiration, signal,
principle or feedback verdict. Replies require `WAKA_CONVERSATION_REPLIES=1`;
otherwise saving has a zero-call budget. When enabled, Send commits the user
message and reply request in one transaction, so a lost response cannot strand
the message between saving and enqueueing or duplicate it on replay.
The first Send may create the conversation, its first authored message and
that reply request in the same transaction. Opening a new-chat composer does
not create an empty conversation. Client-generated conversation/message IDs
survive uncertain outcomes; a changed first-message replay conflicts.

The selected profile owns its chat list, messages, drafts, and saved takeaways,
as well as its memory layers. Agent chat links carry the profile ID so reloads
retain that owner. New chats use that profile's memory alone. Changing the
selected profile never moves an existing conversation or merges its messages.

A conversation may start from an owned, currently readable Principle via
`initial_principle_id`. This prioritizes the current wording in context without
inventing a user message. Its profile-bearing foreign key clears only the source
ID on deletion, preserving conversation history. Merely opening a conversation
does not request a reply.

`conversations.perspective` (migration 0075) says whose memory the replies
stand on: `mine` (the owning profile's saves, and every chat before the column),
`agent`, or `both`, each source labelled with whose it is. `agent_profile_id`
names the retained agent memory of an older human-owned conversation. New
conversations accept only `mine`; new `agent`/`both` requests are refused.
An identical retry of an already-created legacy conversation retains its
original binding and message IDs. A pending browser draft first checks its
original conversation ID; only a confirmed 404 permits a personal-memory
create under the same conversation/message/attachment IDs. Failed lookups or
late-commit conflicts retain the original journal for reconciliation.
The ownership is checked again on every read, and if the agent is gone
(`ON DELETE SET NULL`) or no longer the account's, the chat quietly reads the
person's own memory. This explicit perspective mechanism is retained for
existing human-owned conversations; the profile-scoped UI starts new chats with `mine` and does not
automatically read another profile's memory.

For a chat owned directly by an agent profile, `mine` still means that owning
profile. The reply input labels its sources as agent memory and describes them
as that agent's records, not the human's biography or work performed by WAKA.
This attribution does not change the stored perspective or borrow human saves.

Milestone 6 adds `conversation_reply_requests`, separate from user messages.
One pending/running reply is allowed per conversation. An initial request or
explicit retry compares the last request ID under the conversation lock: a
replayed retry joins its successor instead of dispatching twice. Each attempt
may dispatch at most one query embedding and one answer; ambiguous failures
require a new, explicit retry, which may incur a new provider charge. Limits
are three attempts per user message per hour and twenty reserved provider slots
per account per hour. Both slots are reserved before a hybrid attempt; a stopped
or failed lookup does not refund that reservation. With only one slot left,
the answer uses lexical context rather than exceeding the limit. Answers have
at most 1,200 output tokens. Dispatch timestamps survive
conversation deletion until profile erasure so deletion cannot reset the budget.

The deployed completion queue accepts SendMessage only from the S3 service for
the exact attachment bucket ARN and its AWS account. This is an explicit queue
resource policy; SST3.19.3's legacy subscription helper permits additional service
principals without a source condition and is not used for this boundary. Bucket
notification creation depends on that policy and retains AWS destination
validation. The cleanup consumer's IAM role is limited to its queue, attachment
bucket's object deletion and ordinary Lambda logging/tracing; it receives no
model-provider keys. No bucket CRUD link is granted to this consumer.

`account_transcription_limits` (migration 0163) holds one durable row per
account: the seconds of recordings sent to be written out in the current
24-hour window, cascading on account deletion. It is its own row and not a sum
over attachments, so deleting a recording gives no time back.

Request admission is separate from provider spending. `account_chat_limits`
(migration 0085) holds one durable row per account, cascading on account deletion.
New chat creation, new user messages and newly accepted explicit reply/retry
requests share 20 accepted mutations per minute and 120 per hour, across every
owned profile and signed-in device. A create or Send with its inline reply is
one mutation. Each counter uses a fixed window anchored at its first accepted
mutation; a window restarts at or after 60 seconds / 3,600 seconds. Adjacent
windows can admit two bursts around the boundary; this is not a sliding window.

Both counters and the product mutation commit in the same transaction under the
counter row lock. Validation, tenancy, revision conflicts and idempotent replay
precede charging; a refused transaction saves neither counter increments nor
partial messages/reply jobs. Stop/delete/read/recovery remain available at quota.
429 uses `chat_rate_limited`, a positive integer `Retry-After` (at most 3,600
seconds), and the same `retryAfterSeconds` JSON field. Storage failure fails
closed before commit or worker wake. No source-IP claim or forwarded-header
trust is used. These code-pinned defaults are request-abuse controls, not a
whole-app dollar cap; existing provider reservations and worker budgets remain.

Stop is a publication fence, not a promise to undo provider billing. New messages,
memory changes, deletion and lost worker ownership prevent late publication.
The final source check and reply insert hold the selected memories' generation
revisions and the selected raw inspirations' material revisions. Raw captures
need their own fence because they can enter chat before forming any signal and
therefore need not advance a profile's generation revision when edited. These
locks exist only in the final transaction, never across a provider call. A busy
editor wins rather than waiting back on its source row; the message and paid
dispatch record remain, with an explicit retry required after failed publication.
Replies cite numbered current sources with verified quotes; persisted reference
metadata contains only source identity and a content/state hash. Historical
assistant words whose references changed are labeled and excluded from future
generation. They are conversation history, not new personal memory. Deleting
the conversation erases those words and reference metadata. Source access is
revalidated when opening a citation; no stale copied excerpt is served.
`context_sources` stores only the selected source identities/hashes, separate
from the citations actually used in the answer. It is null for older attempts
without selection metadata; new attempts record even an empty selection.
The retained context API revalidates that selection; the current UI does not
expose the former memory drawer or a separate citation list. Conversation deletion erases
both sets of reference metadata while retaining the budget timestamps.

### Application-authored conversation opening

A conversation may bind one `opening` descriptor when it is created. This is
application-authored context, not a generated assistant turn or a human message.
The descriptor contains a version, locale, closed prompt key or owned source
identities and current content/state hashes. It contains no copied capture,
reading, quote or arbitrary client-authored assistant/system words. A Why opening
also binds the ordered, server-resolved evidence identities. The human's first
message stays exact and retains position one.

Creation, opening binding, first message and reply intent commit atomically.
Retries compare the immutable descriptor as well as the first message; an old
client or journal without an opening remains compatible. Read and model context
resolve the descriptor through the same ownership/current-source gates as chat
citations. Changed/deleted sources make the opening unavailable; the same identity
must never silently acquire new words. Opening sources participate in the reply's
existing source/revision publication fences. A closed public prompt is resolved
from its locale catalogue; dated activity openings are reconstructed from owned
records at the bound observation time and fail closed if that view changes.
Conversation deletion erases the descriptor; profile/account deletion cascades it.

Client-generated conversation/message IDs make retry idempotent. A replay with
different content conflicts rather than overwriting words. Deleting a
conversation erases its messages and keeps only a content-free conversation
tombstone, so delayed retries cannot recreate it. Profile/account erasure removes
the tombstone too. Profile export includes active conversations and their messages.
Messages reference their conversation with a profile-bearing foreign key.

The initial limits are 100 active conversations per profile, 200 messages per
conversation and 4,000 characters per user message. Context reads are bounded to
16,000 text characters and freshly select only that profile's current readable
Principles, live Top of mind and keyword-matched owned inspiration material.
Questions about changes in thinking can additionally read earlier Top of Mind
records. The reader uses up to three live entries plus one different entry from
each of at most two earlier versions, scanning at most three superseded
meaningful artifacts and fourteen earlier entries. Ordinary questions remain
live-only. No-change audits and exact copies of current wording do not become
evidence of a change. Earlier records obey the same owned, current-support and
human-wording policy as the private history surface; unsupported machine words,
dismissed entries and deleted evidence are not revived.

An earlier record carries its artifact publication date and version. That date
does not prove when a belief changed or when a later human edit happened.
Chat compares supplied earlier/current wording tentatively, and abstains when
the selected records cannot support the requested comparison. The UI labels
earlier sources with their record date before selection and on reopening.
New reading-reference proofs use `reading-v2`, binding complete wording,
revision, entry identity, human lock, current support, publication date and
artifact version before excerpting. Supersession alone preserves that proof;
old text-only proofs remain valid only against the same currently readable
owned words. Reply references record whether they were already historical when
cited, so deliberate use of history is not immediately marked changed. A
formerly current source becoming historical still marks the old reply changed.
These are optional fields in existing JSON metadata, not a new memory layer or
a database migration. Historical date labels and selected-source messages use
the UTC record date, matching the supplied model dates across device timezones.

Conversation reads validate unique source identities once per read rather than
once per assistant message. Batches group by owner and source kind, skipping
empty kinds: at most ten principles, five reading entries or six inspirations
per query. These sizes fit the original per-kind excerpt allowances even when
every source is full length; each citation still checks its current or legacy proof. Legacy
inspiration references retain both original-text and enriched projections where
needed. No source cache survives the request, and per-message historical/stale
status is preserved. At most 200 message groups and three citations per group
are accepted. The 200-message conversation limit remains. Browser reads request
the latest thirty messages initially, then expand the loaded span by thirty
positions on explicit request. Every refresh revalidates the loaded span.
`messageWindowStart` is a response boundary over immutable message positions,
not another message identity or stored revision. Total `revision` remains the
write fence; partial DTOs must be contiguous through that total revision.
Legacy requests without window parameters still receive the complete thread.
Writes validate against the full conversation, and a replay response includes
its original message confirmation even outside the requested tail. Invalid
write windows roll back. Uncertain-write recovery first checks current state,
then expands only when later messages hide its expected confirmation position.
Session scroll metadata remembers the account/profile/conversation-scoped
loaded boundary, never raw words; legacy scroll records restore the full span.

Material includes saved reflection answers and ready link/image/audio text;
an audio correction replaces the original transcript rather than adding a
second account of it. Excerpts distinguish human reflections from generated
descriptions. At most six inspiration candidates are selected, with 1,600
characters per source and 4,000 inspiration characters in the reply context.
The bounded reader includes at most three reflection and three attachment
passages per source and marks omissions. Short continuation queries may reuse
the preceding substantive human topic, never an assistant's unadopted claim.
New citation identities include the personal material revision; old plain-text
citations retain their original text-only identity and offsets. Ranking,
contested state, human wording and unconfirmed support stay explicit; stale
machine claims and deleted originals are not retrieved. Context is never a
cached copy in the conversation and must be rebuilt before future generation.
When current-model personal embeddings are available, the worker can combine
lexical matches with semantic matches and a diversity penalty. Selection
abstains on weak uncorroborated similarity: the existing 0.6 floor is
used with keyword support, otherwise 0.65. Candidates remain near the strongest
match (within 0.03, or at least 0.75); unindexed lexical matches remain available.
These chat-only values were selected by the recorded retrieval comparison,
not applied to signal derivation or Principle eligibility. Query embedding
runs outside DB locks, with a five-second header and ten-second total deadline;
Stop and source changes are rechecked before answering. The scan uses at most
500 most recently indexed owned personal vectors, validates at most 24 candidates against
current canonical input, and selects at most six inspirations. Canonical checks
are capped at 12,000 characters and 16 contributing children per type; oversized
or stale material is not admitted through the semantic path, but can still match
lexically. This is a bounded selection, not a claim to inspect the entire archive.
Embedding failure falls back to lexical context. Migration 0065 adds selection
metadata, lookup accounting and the bounded-scan index before this worker runs.
Natural-language retrieval quality requires the separately recorded evaluation;
synthetic-vector tests alone do not establish it.

### Selected thoughts from a conversation

Only an explicit capture creates an inspiration from chat. A user message can
be selected and edited; an assistant suggestion stays in the conversation until
the person writes and confirms their own takeaway. Unadopted assistant text is
never sent to the inspiration learning pipeline. Saving does not edit a Principle.

`inspiration_conversation_origins` records `user` or `adopted` authorship and a
tenant-bearing link to the selected message. It stores no copied chat excerpt.
The normal capture receipt binds the full request, including the selected span
and explicit adoption, so retry returns the same inspiration. Chat captures are
private at creation. Deleting the conversation clears its provenance link but
keeps the deliberately saved inspiration and authorship; deleting the inspiration
removes its provenance. Profile export includes provenance, and account erasure
removes it. Ordinary inspiration editing does not relabel its historical origin.

### Conversation corrections

A correction is a new user message with an optional `corrects_message_id`
pointing to an earlier assistant message in the same profile/conversation. It
does not rewrite history, create memory or edit a Principle. Reply context labels
the correction and prioritizes the current user view over earlier interpretations.
For an ordinary deliberate correction, the provider and citation parser omit
saved sources rather than rearguing them. An explicit comparison request keeps
those sources. This does not erase memory, rewrite earlier messages or change
past receipts. The current reply records no selected saved sources and skips
query embedding; an explicit comparison retains normal retrieval.
Principle editing is a separate confirmation of exact wording and its observed
`statement_revision`. A stale edit conflicts; an exact retry of the immediately
applied revision is a no-op. Existing statement history and human locks apply.

## Operational monitoring

Normal queue work is pushed on enqueue, with bounded asynchronous redelivery
and a daily safety sweep. The development fifteen-minute recovery timer was
removed on 2026-10-15 because its idle queries repeatedly woke the serverless
database. There is no periodic recovery heartbeat or missing-heartbeat alarm.

When Scheduler is configured, `packages/api/src/lib/background-job-wake.ts`
creates only self-deleting, one-time `at(...)` schedules for actual queue work:
one pending wake per profile/deadline group, and a watchdog for a claimed job's
15-minute lease. The watchdog is armed before provider work; a scheduling
failure releases the unspent claim as a support hold. Completion, source
deletion and profile/account erasure cancel recorded timers after settlement
or commit. A still-running original lease keeps its watchdog if settlement
failed. No source words or credentials enter the schedule payload.

Each pending group has a fresh token. A replacement cancels the old generation;
late or duplicate deliveries cannot drain an armed newer generation. Deliveries
recheck profile, exact deadline or lease/attempt, request version and current
status before ordinary claims. Invalid or early events do not run models.
A full recovery batch schedules one continuation only after proving that
unarmed work remains; an empty queue never schedules a successor. Recovery
runs after activity, an explicit inspection or the existing daily sweep.
Scheduler transport retries and Lambda async retries are bounded, not a poll.
Missed delivery still has the daily fallback; cloud timing, cancellation and
notification delivery require deployed verification.

An explicitly invoked recovery inspection can still use the claim predicate
and a five-minute grace from `run_after` or lease expiry. It takes at most five
overdue claims in one pass, retaining fairness, account budgets, request
identities and attempt ceilings. Exhausted stale leases are reported for
operator intervention rather than automatically revived.

An inspection emits stage-level overdue counts, oldest overdue age, exhausted
leases and a check count. The two passive backlog/exhausted-work alarms do not
query the database and treat missing samples as non-breaching. Notifications
require an explicit SNS topic. The development deployment verifies through
EventBridge reads that the worker's daily sweep is its only recurring trigger;
job-specific Scheduler events must use `at(...)`, never `rate(...)` or cron.

Local queue drains and maintenance commands are one-shot; the local API only
sets a timer for a known supported pending job and stops when no work remains.
No hourly maintenance or seconds-based drain loop runs from `dev:local`.

`background_job_runs` (migration 0082) is account-scoped operational metadata,
not memory: opaque job ID, request version, attempt and start timestamp. A claim
and its run record commit together. It preserves throughput accounting across
job reuse and source/profile removal. It has no raw words or credentials, no
job/profile FK that could refund spent work, and an account FK that cascades on
account erasure. Holds refund only their own claim. Records older than two days
are removed by existing daily maintenance; they create no timer or poll.

Ordinary job failures are retried with backoff (three attempts by default;
repeated malformed output can stop earlier), then retained as failed with a
sanitized `last_error`. The daily sweep does not automatically revive terminal
failed jobs. Worker summaries and generation diagnostics are logs, not delivered
owner notifications. The recovery alarms above sample explicit recovery
inspections, not every terminal failure. There are no configured API-error or
browser-error notification paths in the application infrastructure; render
boundaries report to the browser console. Owner alert delivery and a real
failure/recovery exercise remain production gates in `docs/goals/beta-readiness.md`.

Model transports emit numeric attempt, token and billing metadata without
prompts, responses, vectors, credentials or account IDs. OpenRouter's returned
`usage.cost` is recorded when finite and nonnegative. Missing/invalid cost and
ambiguous failures remain unpriced, never free. Gemini token metadata is
recorded without invented dollar estimates. Dimensions are only stage/provider,
with closed operation labels as ordinary log fields. These metrics observe
spending; they are not a dollar-cap enforcement ledger or proof of provider
retention settings. Per-environment limits and alert recipients require explicit
configuration and deployed verification. Existing call/job budgets still apply.

Operator checks distinguish configured facts from unverified deployment facts.
Runtime verification accepts only the stage's explicit HTTPS API/web origins,
production cookie settings, stage/model tags and no fixture-address overrides.
It does not attest proxy topology, database isolation, provider privacy or
monetary limits. No URL, key label, credential or provider failure body is echoed.

OpenRouter requests support restrictive opt-in policy: data collection may be
denied and zero retention required. Unset preferences leave account policy
untouched; no request disables an account-level restriction. Invalid policy is
refused before dispatch, and missing eligible routes do not trigger a silent
provider fallback. Gemini policy is separate. Source code or a synthetic routing
probe does not establish deployed settings or contractual retention behavior.

## The four layers

| | Layer 1 — **Inspiration** | Layer 2 — **Signal** | Layer 3 — **Top of mind** | Layer 4 — **Principle** |
|---|---|---|---|---|
| What | Raw capture: text, links, images | Distilled, durable pattern derived from inspirations | The synthesized artifact: what currently matters | How the profile chooses, stripped of context — a directive that survives its situations |
| Created by | Humans and agents (per the permission matrix) | WAKA server (background generation) | WAKA server (generated from signals) | WAKA server (nightly, from long-lived signals) + owner declarations |
| Modified by | Owner-profile admin; captures are editable and deletable | Curated/edited by the profile's admin; mainly machine-made | Edited by the profile's admin (personal) / members together (group) | Owner only: declare, edit (locks), reorder (sticky rank), delete, dispute |
| Cardinality | Unbounded list per profile — editable, deletable, **not** append-only | Evolving set per profile | **Exactly one** per profile; exactly one per group | Growing, **uncapped** set per profile — expensive to earn, merged on overlap |
| Visibility | Private to the owning profile's account | Private by default; shareable per group — the unit walls consume | Profile: account (+ optional public surface); group: members | Account-private; **not shareable** (v1); served to the profile's own credentialed tools via the canonical machine rendering |

The pipeline, per SPACE, and the rules are the same in every one of
them: a space's ground is what is visible in it; a space's signals are
distilled from its own ground; a space's top of mind is those signals
after people have acted on them — alone in your own space, together in
a room. For a person: inspirations accumulate → WAKA distills signals →
signals synthesize into the top of mind → what keeps surviving
distills, nightly, into principles.

**A room runs the same pipeline over a pooled ground** (founder ruling,
2026-08-24: "that room should create signals based on x+y+z"). A room's
ground is its members' public memories — x from one person, y from
another, z from a third — and the room distils ITS OWN signals from
them, owned by the room's mind (a `group`-type profile, migrations
0024/0025) rather than by any member. Three rules keep that honest:

- **Visibility stays global and two-valued.** One switch — private, or
  public to every room its owner is in. Per-room visibility is
  deliberately out of scope.
- **A room's signal appears only once memories from at least two
  different members stand under it.** A pattern one person's memories
  support is that person's own signal, already forming on their own
  wall, and must not wear the room's name — everything a room says
  about itself is genuinely collective.
- **The evidence asymmetry is deliberate, and it is not a global
  relaxation.** A ROOM's entries may name the memories that fed them,
  because a room's ground is public-to-the-room by construction — every
  memory on it was put there by its owner's own switch. **Your own top
  of mind keeps "that, never which."**

The room's top of mind is generated from the room's own signals through
the same synthesis pipeline, still gated by the members' affirmations
and proposals. Sharing an already-formed personal signal into a room
("say out loud") retires as the way statements reach a room — the
`signal_shares` record survives as history (the export still carries
it; the record outlives the verb), but the wall's future is what the
room grew. Principles do not participate in groups (v1).

## Inspiration (layer 1)

### Personal capture extension approved 2026 10 02

The owner approved recorded audio as an inspiration input and one composer for
text, links, photos and recordings. An inspiration may have empty authored text
when it has attachments; presentation labels must not be stored as invented
human prose. A bundle save identifies one immutable intent and commits its
inspiration, attachment rows and processing request atomically after uploads.
Replaying it returns current owned data without creating another attachment.

`attachment_objects` is the durable lifecycle ledger for uploaded bytes, not
another memory owner. Its primary identity is the SHA-256 of the storage key.
It has no cascading profile/account foreign key: deletion must not erase the
last cleanup inventory. Attachment and retained-copy removal records cleanup
in the source transaction, including cascades and key replacement. Cleanup
rechecks all live rows and retained copies under the same storage-key lock as
finalization/restoration. A closed object cannot be rebound by a stale finalize.
The reference check and closed decision commit before any external DELETE.
Physical deletion and SQL settlement are separate phases; a worker dying in
either phase leaves the committed closed fence and retry inventory intact.
Every cleanup/completion request increments a monotonic `generation`; success
settles only its claimed generation, so an event during I/O cannot be erased by
an older attempt. A five-minute claim deadline permits restart recovery without
holding a transaction/second connection during network I/O.
Transport failures and individual S3 errors retain retry state across workers.
Successful deletion retains only the opaque hash/closure receipt; the raw key
and issuance owner metadata are cleared. The existing account-erasure path
still refuses to erase its SQL inventory until deletion of recorded bytes
succeeds; the ledger supplements that guarantee.
The ledger pins normalized bucket, region and endpoint identity at issuance.
Cleanup refuses a different configured store. Historical keys without an
authoritative store binding retain pending inventory for explicit operator
binding; a URL alone cannot establish which custom endpoint held the bytes.

Presign persists issuance before releasing the URL, without creating an
attachment. An unreferenced issuance becomes eligible for reconciliation after
24 hours; profile/account erasure requests it immediately. That grace period
is a finalization allowance, not a claim about maximum upload duration. A PUT
started while a URL is valid may finish after expiry and after a deletion pass.
Completed-object events therefore re-arm cleanup even for a closed hash.
Events are duplicate/out-of-order safe and never reopen a closed object for
finalization. Durable retries and the existing daily safety sweep reconcile
abandoned uploads; no new idle database polling timer is added. Cloud event
delivery, dead-letter monitoring, lifecycle configuration and actual erasure
latency remain operational acceptance gates, not consequences of SQL alone.

Audio is an attachment kind. Its original bytes remain separate from
`audio_transcription` enrichment, stored as the attachment's machine-derived
enrichment text. New audio captures request the existing durable enrichment job;
valid completed transcripts are reused for the same attachment. No intelligible
speech is unavailable material, not invented words. The
`transcript_correction` is separately authored content that machine retries
must never overwrite. Null selects the machine transcript; an empty correction
explicitly means no usable words. The attachment's `transcript_revision` changes
when transcript processing or the correction changes; clients compare this
number when editing, and workers reject results prepared before such a change.
`transcript_corrected_at` records the explicit owner action. Effective attachment
material prefers the correction for extraction, embeddings and source checks,
without promoting it into a second inspiration. Correction changes invalidate
stale quotes/vectors and request learning in the same transaction. Export and
erasure include original transcript and correction with their attachment.
Explicit enrichment retries are limited to three per attachment per one-hour
window beginning at the first explicit retry (`enrichment_retry_count`, `enrichment_retry_window_at`),
in addition to existing worker attempt and account budgets. Joining already
pending work consumes no new retry; exhausting this window never removes the
original recording or the person's correction. Link/image preview recovery and
whole-inspiration recovery use this same budget, not an alternate retry path.
Original audio, transcript and answers from the same capture do not establish
independent repeated experiences.

The approved later review/conversation/export contracts are detailed in
[the personal capture contract](plans/2026-10-02-capture-foundation-contract.md).
The current avatar review offers collector picks, saved-inspiration relevance
checks, and current signal verdicts. Relevance is metadata on the original:
`memory_excluded_at` keeps an original in the archive while excluding it from
machine memory; `review_after` schedules its next user-initiated check.
`review_version`, `review_request_id`, and `review_choice` fence concurrent and
retried decisions. A relevance choice is not signal feedback and never adds
evidence or rewrites the original. “Later” defers seven days; “Still relevant”
defers a year (`review_after` still stores thirty days on from the answer, and
the read adds the rest, so a yes from before 2026-12-29 holds as long). “No longer relevant” withdraws its derived support and
keeps its words and attachments. The archive can make it relevant again.
Human-locked wording is preserved under the existing unsupported rules.
Eligibility is calculated on reads, with no scheduled database polling.
Current ordering and repeat rules are in [generation.md](generation.md#review-what-waka-asks-and-when).
The older, separate inspiration-reflection UI was removed. Its session storage/routes below remain
for compatibility, retained answers and owner export; they are not a second
current UI journey. The opt-in conversation reply contract is specified above. Review skipping is
session-local, a review selection is not a verdict on a principle, and multiple
source references do not multiply one authored response. A selected principle
may be explicitly exported as an image under that contract; this extends the
earlier no-sharing v1 rule only to the user's chosen artifact, not public access
to principles, inspirations, answers or audio. Export-only wording edits do not
rewrite the underlying principle.

The review implementation contract uses `review_sessions` and `review_items`.
A session belongs to one profile and stores its stable id, creation-input hash,
revision, cursor and optional completion time. A profile has at most one open
session. Items reference both `(profile_id, session_id)` and
`(profile_id, inspiration_id)`, keep a fixed position and the material revision
at session creation or the latest acknowledged choice, and hold a nullable
`keep`/`skip` choice. Read-only viewing does not change that revision. They never copy source text.
Source deletion removes its item by cascade, without inserting a replacement
or changing the remaining order. Current revision is checked when a choice is
written; stale tabs cannot overwrite a newer session decision. A repeated
create uses the same session id and input hash rather than creating a second
review. Review metadata is exported and cascades with the profile.

The retained review API selects one inspiration at a time. New suggested
sessions contain one source, prioritizing those without a
saved reflection or prior review choice, then newest first. Sources with a
confirmed review choice or authored, nonblank, unskipped reflection in the last
24 hours are held back; eligible revisits rotate by oldest engagement first.
Explicit legacy manifests retain their
five-source bound and original order so old sessions and request replays remain
valid. A new inspiration never changes an open session's fixed manifest.

Single-inspiration reflection uses the existing `reflections` rows and their
owner-scoped save/recovery protocol, not a cross-source `review_answers` row.
Follow-up questions use only that inspiration and its reflection thread. Next
records session progress (`keep` when a saved reflection exists, otherwise
`skip`), completes an exhausted session and opens the next suggested original.
Next is never deletion or a verdict on a signal/principle. Closing preserves
the open review and unfinished reflection drafts. Opening Home only reads the
resume state; entering Review explicitly starts the session, with no model call.

Review reads/start may opt into `include=current`. That response includes only
the current owned inspiration and its `materialRevision`, read with the review
cursor/revision and children in the same repeatable-read transaction. The
client checks owner, identity and material revision before using it. Home's
resume read stays metadata-only. Replacing `/review/new` with its committed ID
retains that confirmed response; unrelated navigation, identities and explicit
refreshes still revalidate. An empty start may report whether originals exist,
without an extra client-side archive count or any generation work.
An older API's rejection of the opt-in query may negotiate a read-only legacy
fallback before starting. A rejected or uncertain POST is never automatically
replayed for compatibility; its durable identity and explicit recovery remain.

Current APIs advertise `supportsAdvance`. Explicit Next uses one atomic
`/advance` request to save its versioned choice, complete an exhausted session
and create the next suggested single-source review. The response includes that
current owned original, not a prefetched or cached copy. A client-generated
next session ID and its creation-input hash bind the previous session, observed
revision, source revision and choice. Repeating the same request returns its
existing successor rather than skipping again; an empty successor result cannot
start a later capture on replay. Legacy multi-item manifests advance within
their fixed order first. Conflicts or creation failure roll back the transition.
The browser journals the intent before posting, retains a confirmed bundle
through the route change and reconciles a lost response with scoped reads.
Older APIs retain the existing multi-request flow without an automatic write
retry. No inspiration is deleted or model work created by Next.

Removal is the existing permanent inspiration deletion, including its server
reflections, attachments and evidence links. Review requires confirmation and
sends the observed personal material revision. The DELETE route checks that
revision under the source lock and rejects a changed original before mutation.
Unversioned existing delete clients remain compatible. A lost delete response
is reconciled with an owned GET, never an automatic second DELETE. This is not
a recoverable archive; the UI must not offer an undo it cannot honor.

Historical cross-source answers, their cited links and unfinished device drafts
remain accessible/copyable; they are not rewritten into per-item reflections.
The following R05/R08 contracts describe that retained historical pipeline,
not the default Review interaction.

R05 uses one profile-owned `review_answers` row per authored response and
`review_answer_sources` links to the reviewed items and their material revisions.
A one-source answer has one focused (`referenced`) link; a cross-source answer
has several, not several copies of the words. Context-only links also record
every input the model saw, so an uncited input cannot bypass invalidation.
`source_count` records that full context set's original size. The same generated-question job may receive only
one answer, and the answer's client id/input hash make response-loss replay safe.
Generated questions live in metered `generate_review_question` jobs, cite only
the current kept sources, and are served only for a matching context hash.
Opening or checking a review never queues a question. Explicit requests are
limited to three per context per hour, in addition to worker/account budgets.
Each attempt retains its own budget record; invalidation clears its content
instead of deleting that record. Status reads compare source revisions and
answer history without reloading attachment bodies.

Human answer text survives source edits/removal as private session history.
If a referenced source changes or its link disappears, generated question text
is redacted and the answer context is marked invalid. Those historical answers
are not silently reused as current grounded dialogue. Editing or removing an
earlier answer also redacts later AI premises that may depend on it, while
preserving the later human answers. Explicit answer removal clears its words,
AI context and links, retaining a minimal deletion receipt so a lost-response
retry cannot recreate it. Deleted answers are absent from history and export;
account/session erasure removes the receipts too. Export includes live answers
and their remaining source links.
These rows do not yet feed signal/principle generation: R08 must establish
lineage-aware evidence behavior before that integration. Selections or multiple
links never establish multiple independent experiences by themselves.

R08's integration contract keeps review support distinct from raw inspiration
support: a generated claim must cite actual owned human answers and their
current revisions, not the AI question or the keep/skip choice. An answer is
never copied into each inspiration's material. Support extraction, reassessment,
withdrawal and display must preserve that source kind; the runtime integration
is not enabled yet.

Independent support has two limits. An inspiration (including its attachments,
transcript and reflection) contributes at most one witness. All answers in one
review session contribute at most one review witness to a given signal. A
review witness names only its focused source origins, not context-only inputs.
One origin cannot be spent twice across direct and review witnesses. Counting
uses a maximum one-to-one matching between witness units and eligible origins,
preferring direct inspiration witnesses and then older review witnesses with
stable id ties. This preserves independently supporting originals: reviewing
two established witnesses together does not merge them into one. Repeated
replies or a replay cannot manufacture additional independent origins.

Counting does not establish semantic support: only already-validated witness
rows enter this calculation. A direct witness uses its inspiration's creation
time; a review unit uses the earliest supporting human answer's creation time
for its matched focused origin,
never the oldest contextual source date or an edit/retry time. The existing
promotion threshold and confidence/Principles coefficients are unchanged.
All count, confidence, recency and longevity consumers must use the same
selected units before review support is enabled. This bounds what can be
claimed from stored provenance; it does not infer a person's unrecorded lived
experiences or equate an `experience` workspace label with an independent event.

Review support is stored as `signal_review_evidence`: one metadata relationship
per signal and human answer, with tenant-bearing signal/session/answer foreign
keys, statement and answer revisions, source count and whether the then-current
AI question was included as context. `signal_review_evidence_sources` records
the current material revision and focused/context-only role of every allowed
source read in that assessment. It references the answer's original source
relationship as well as the evidence relationship. These are assessment-time
versions, distinct from the question-time versions in `review_answer_sources`.
No answer, question, quote or generated reason is copied into these tables.

A changed source or earlier answer withdraws the old AI premise immediately.
Reassessment may still use surviving self-contained human words against current
allowed material, without restoring that premise or assuming positive support.
No surviving focused origin means no eligible review witness. An answer edit,
deletion, context change or support-link mutation must fence in-flight generation;
old relationships cannot be served merely because their ids still exist.
Only the owning personal/agent profile may receive this support, never a room.
The review support producer remains unfinished until its queue, reassessment,
read projections and promotion guard share this contract.

The producer uses `review_signal_support` for the last version-bound assessment
of an answer/claim pair and its last explicit positive or negative verdict.
An unresolved follow-up cannot erase an earlier withdrawal. The metadata carries
no source words. `review_answer_processing` binds a source fingerprint and one
numbered background request to completed derivation and an eventual reading
request; queued work is not completion. Both belong to the answer's profile,
export as private metadata and cascade with that profile. Deleted answers keep
only the existing minimal tombstone; neither retries nor metadata receipts may
recreate their words. Implementation and semantic verification remain in progress.

Answer writes and relevant source/statement changes transactionally request
`derive_review_answer` work. A pass first reassesses existing support, then
discovers new statements from the person's complete answer. AI questions and
original attachments are context, not newly authored evidence. A committed
withdrawal survives a later discovery failure. Review candidates require a
semantic match verdict even above the raw inspiration cosine attach threshold;
negated or time-limited positions must not merge merely because vectors are close.

`review_model_runs` records the owning profile, claimed job and lease timestamp
immediately before a review attempt's first model request. It carries no words.
Replaying a committed result does not spend another slot; another lease that
calls a model does. Job deletion clears only its reference, preserving the
account's window usage. Profile erasure removes these private records and export
includes them. This is a bounded-attempt meter, not token billing; other job
types retain their existing start-based meter. Result-job and run-job foreign
keys carry the profile and use partial SET NULL in migration 0059.

A review reading result is recorded in the artifact publication transaction.
Finishing extraction later preserves that exact artifact id and version,
including when the queue row has been removed. A newer numbered answer request
withholds the older result until the current work completes. A session result
is ready only when every surviving answer has completed; an earlier answer's
result cannot stand in for pending answers. Explicit recovery resumes the
unfinished stage without saving another answer or generating another question.
The result may be changed, unchanged or empty. Related Principles are existing
owned rows whose current citations include this review; session completion
itself does not create a Principle.

### Existing inspiration behavior

A capture event. Whatever arrived: pasted text, a link, an image, an
agent's relayed excerpt, an agent's own observation.

- **Editable and deletable.** Editing an inspiration re-derives the
  signals it supports. Deleting one removes its evidence links; a signal
  that loses all evidence is retired — unless human-locked, in which case
  its text stays and it is marked unsupported.
- **Provenance is recorded at capture**, two facts kept distinct:
  - *which session captured it* (the bound profile — audit), and
  - *whose initiative the content is*: `source: "app"` for
    human-directed content (their words, relayed or typed), `source:
    "agent"` for agent-initiated content. Since the 2026-08-29 ruling an
    agent-bound session cannot save into the human profile at all, so a
    human stack gains `source: "agent"` rows only from history predating
    the ruling; an agent's own stack is where its observations live.
- Inspirations carry a **`visibility`** of `private` (the default, at the
  column level) or `public`, chosen by the person who saved it and editable
  in both directions afterwards. Only `public` ones cross an account
  boundary, and only into the rooms that person's account belongs to —
  there is no world-readable capture. A room's *field* is exactly this: the
  public captures of its current members, each carrying whose it is.
  Closing one again removes it from every room at once, since no copy is
  made anywhere.

  This reverses the original rule ("inspirations never cross an account
  boundary; only signals are shareable"). A room that could show only the
  machine's readings of what people keep, and never what they actually
  kept, was a thinner room than the product wanted. The gate is per capture
  and never inferred.

  **Cohorts do not ride on `visibility` (goal `the-week-comes-home`,
  2026-12-23).** Rooms are gone, so `public` is now read by nothing that
  crosses an account: the `/@handle` page never shows inspirations, and only
  the embedding indexer still builds a `public`-scope copy. Reusing it for a
  cohort would put every save a person marked `public` in the room era into
  any cohort they later join, without a fresh choice. So a save enters a
  cohort only through its own row, `group_inspirations (group_id,
  inspiration_id, profile_id, group_moment_id)`, written per save by its
  owner, with composite foreign keys so the row can name only an inspiration
  of its own profile and a moment of its own group. Members of that group see
  it with the saver's name; nobody else does; leaving the group or erasing
  the account removes the rows. `visibility` is left as it is.

  **What a student did with their own sharing is kept, for them and for
  counting (2026-12-26).** Each time a save goes into a cohort and each time
  it comes out, one line is added to `group_placement_events`: the time, why
  it came out (taken out, left, save deleted), the notice version, and who
  did it, which a check constraint holds to the save's owner. Lines are
  never rewritten (a trigger refuses). `who_else_first_shown` keeps the first
  time a student was answered with a classmate's name, not who was named.
  `group_tallies` keeps two counts per cohort with no person and no time:
  "Not now" pressed on the notice, and members who erased. No route serves
  any of it; the person's export carries their own lines, and
  `cohort-baseline.ts --assumptions` prints counts with a floor of five.
  Erasure removes the person's lines.

  **Who kept the same is worked out once for a whole cohort
  (2026-12-30).** `group_alike` holds, for one cohort, the ids of who to name
  under each placed save: no word, no vector, no score. It is never believed
  by itself: the query that reads it works out a fingerprint of everything it
  rests on (the compared saves' words, readings, links and places in memory,
  tender and its revision, consents, the cohort, who is apart from whom, and
  the rule's own version) and does not use the row unless they match, and who
  may be named is asked again there. So a leaving, a deletion or a changed
  save needs no clearing up to take effect. Leaving, being removed and
  erasure delete the rows with that person in them all the same. No route
  serves it, it is in no export (the reason stands in `LEFT_OUT`), and it can
  be emptied at any time: the next reader makes it again.

  **Every read of a person by someone else is kept, for that person
  (2026-12-26).** When a cohort door answers somebody with another person in
  the answer, one line is added to `group_read_ledger` before the answer
  leaves: whose data, who read it, in which seat (organizer or member),
  which door, which day. One line per person, reader, door and day. If the
  line cannot be written the answer is not served. Lines are never rewritten
  (a trigger refuses, except that a reader who erases their account goes
  blank in it). No route serves any of it; the person's export carries
  their own lines summed by day, without which classmate it was; erasing
  the person removes them.

  **What stays of a pod has nobody in it (2026-12-26).** `pod_lasting` keeps
  one row per approved pod: whether it formed from two members both saying
  "keep talking" or from shared saves alone, whether its members gave one
  city or several (never the city), and the first time it said it had done
  its step. It outlives the pod's seats and its step, and goes with the
  cohort. No route serves it.

  What is still absolute: **evidence never crosses**. A signal's evidence
  names the exact spans of the memories behind it, and sharing a statement
  has never shipped its grounds. A consequence worth knowing: a shared
  statement may cite memories its author kept private, so a room can show a
  statement whose grounds are not all visible in that room.
- Attachments (links, images, files) hang off the inspiration.
  **Enrichment** is machine-derived capture-time context stored with the
  attachment and never presented as the human's words: a link attachment
  gets a bounded, deterministic fetch of the page (title, description,
  bounded text); an image attachment gets a one-time vision description,
  cached on the attachment and re-derived only if the attachment
  changes. Enrichment exists so layer-2 extraction can read what the
  human *saved*, not only what they typed.
  Successful link/image/audio material is reused on worker replay; a slower
  attempt cannot replace committed success with a failed read. Source ownership,
  source identity and worker claims are rechecked before reuse or publication;
  audio transcript revisions still fence human corrections. Enrichment and its
  learning request commit together. Document files (PDF, Office, text files)
  are stored for opening, with analysis marked unavailable; they are not parsed
  into memory automatically.
- **Reflections** — the short Q&A a human attaches at capture (or later)
  — are layer-1 detail on the inspiration: kept, human-authored, and
  input to personal extraction. Guided follow-up questions use saved answers
  as context. Answers remain personal even when their parent inspiration is
  public: publishing a capture does not publish its reflections.
  Generated follow-up questions also belong to that personal context. Before
  saving one, the worker locks the profile's generation-revision row, reloads
  its exact consumed capture/recent-answer/locale context, and verifies its job
  claim in the same transaction. Changed context or a reclaimed claim cannot
  publish the old question. Unrelated reading/signal changes do not invalidate
  an unchanged question context or spend another model call. Source redaction
  holding the question job wins; generation retries without deadlocking it.
  If a worker saved a question but stopped before queue settlement, a new
  owner may reuse it only after validating its current owned context and
  current question format. Review questions also revalidate every source ID.
  Lost claims are refused before question dispatch, not only at commit.
- **Embedding input scope** separates `personal` material (including answers)
  from `public` material (capture and attachment context, never answers).
  `inspiration_embeddings.input_scope` is part of the vector's identity with
  inspiration and model. Both scopes belong to the capture's owner. Room
  retrieval must never use a personal vector, including legacy vectors.
- **Inspiration save requests** make authored capture/answer submissions
  reconcilable after an ambiguous response. An optional UUID `Idempotency-Key`
  identifies one intent within the target profile. `inspiration_save_requests`
  has a composite `(profile_id, request_id)` primary key; it records the operation,
  a normalized input hash, the created source/answer references and original
  processing metadata in the same transaction as the authored rows and jobs.
  It stores no duplicate words, attachment content, or response-body snapshots.
  Reusing the key for the same operation/input returns the current owned item
  without another write; changed input or operation is a conflict. Concurrent
  submissions share a transaction-scoped request lock; an in-flight conflict
  is retryable, never reported as committed. A missing lookup is not proof that
  an earlier network request cannot still commit.
  Live output links use tenant-bearing composite foreign keys. Deletion clears
  those links and processing metadata before the parent is removed, retaining
  the request/hash as a tombstone until profile erasure. A replay of a removed
  item returns Gone rather than resurrecting it. Replays read current permitted
  material, not stale words from the first response. Historical requests are not
  backfilled or expired into reusable keys. Keyless clients retain the ordinary
  non-idempotent create contract; the browser must preserve one key per pending
  intent, not invent a new key on every retry.
  The browser journals the pending authored input and UUID locally under its
  account/profile (and parent inspiration for answers) before sending. This is
  temporary draft/recovery material, not a stored server-response snapshot or
  generation receipt. Reopen/focus checks are read-only; an explicit retry may
  resend the unchanged intent. Matching drafts settle before the pending record
  is removed, newer drafts survive, and continuation happens after cleanup.
  A save binds its words, selected attachments and draft identity/revision at
  the Save press, before asynchronous storage flushes. Only its own upload
  receipt writes can advance that submitted revision; human edits cannot.
  Each file's presign and upload have a two-minute transfer deadline; failures
  preserve the original bytes and earlier completed receipts for retry.
  Settlement compares revisions after cleanup;
  identical words do not make a newer draft the submitted one. Text-only saves
  retain this identity when IndexedDB is unavailable, relying on the durable
  local save journal rather than claiming file storage succeeded. Removed-save
  reconciliation also awaits draft settlement before releasing the journal.
  The bounded save deadline covers settlement as well as network requests.
  Async settlement checks the active save attempt after each wait, so a late
  cleanup cannot change a newer draft or finish an already superseded retry.
  A newer draft retains its words and new attachments, while cleanup removes
  uploaded object tickets consumed by the confirmed save (or its removed-save
  tombstone). One uploaded object belongs to one attachment; retaining that
  ticket would make the next inspiration conflict. Cleanup is durable before
  the pending save identity is released.
  Validation rejection permits editing; an ambiguous response does not release
  its identity. Corrupt records are never auto-submitted; a confirmed reset
  preserves uninterpreted bytes in a separate, never-auto-adopted recovery key.
- **Inspiration material revisions** distinguish changes to one source from
  changes to a profile or an artifact. `inspiration_revisions` holds personal
  and public counters for that inspiration, advanced transactionally by source
  mutations. Capture and attachment material advance both; usable private
  answers advance only personal material. No-op/timing-only writes do not move
  them. Counters begin at the rollout baseline, not a reconstructed history;
  they contain no source snapshots and imply no completed processing.
- **Inspiration processing** binds source material to a destination profile.
  Each `inspiration_processing` receipt binds one numbered request to its source
  material revision, with the source owner's tenant-bearing FK. Derivation and
  completion are recorded separately on that receipt; latest derived/completed
  revisions can be read from those facts, never inferred from queued work.
  Reprocessing unchanged material creates another receipt, not inherited success.
  Numbered reading requests and an artifact result explain the next stage.
  Source deletion removes this metadata too; no private text is copied into it.
  `derived_at` is written only after a successful, current source pass, not
  queue acceptance. Transient support failures and pending/failed enrichment
  do not certify derivation. Changed standing binds an exact numbered reading
  request; an unchanged pass retains earlier unfinished dependencies, recovering
  failed/missing reads instead of silently dropping them. Genuine no-change
  work without such a dependency may settle against the current artifact.
  Publication records its artifact result in the same transaction. A result
  arriving during extraction is retained, but `completed_at` waits for both
  derivation and the required read while material/permission are current.
  Superseded revisions, withdrawn room material and departed members cannot
  gain a new completion. Completed receipts are historical facts, not promises
  of perpetual support after later edits. Recovery can reuse an already committed
  derivation/result without purchasing another extraction/synthesis.
  Personal processing status is a read-only, profile-scoped snapshot: an owned
  receipt may follow newer material or a later request, but partial publication
  and legacy success are never called completed. Status contains identifiers,
  counters and an owned artifact result, not source words or provider errors.
  Explicit recovery resumes only missing/failed work, preserving active work
  and scheduled holds. Reading-only credentials are not offered recovery.
  The browser keeps one account/profile-scoped metadata reference in session
  storage and boundedly checks status without displaying processing progress or
  recovery controls. Confirmed completion revalidates the owned artifact before
  updating an idle Home screen; open pages and editing are not interrupted.
  Neither a timeout nor an unconfirmed status installs new wording.
  Removed/inaccessible sources withdraw the metadata reference. Actual save and
  load failures remain visible; background failure recovery belongs to the owner.
  Room processing remains an internal destination fact, not a new way to expose
  a member's private source-processing state to the room.
- **Signal input policy** records the derivation contract, not user approval.
  `signals.input_policy = group-public-v1` means the room signal was minted
  using the public projection, authorized current membership, and only
  same-policy context/match targets. Legacy null-policy room signals are
  unverified, not automatically safe because new evidence matches them.
  Preserve them for reviewed historical repair; do not carry them into new
  generation. Personal signals have no room input policy.
- **Derived room output carries the same policy** on
  `top_of_mind_entries.input_policy` and `principles.input_policy`. Current
  safe citations alone cannot certify wording generated from older context.
  Unverified generated output is withheld from reads and prompts, not deleted.
  Protected entries continue in the stored version chain while withheld.
  A locked entry whose exact body was explicitly proposed and accepted by the
  room may expose that approved body; unverified generated belief/prompt text
  and unavailable citations are not included. Approval is permission to share
  those words, not proof that their old machine explanation was safe.
- **Room reads are permission-sensitive snapshots**, including historical
  versions. The browser revalidates on return/focus and while the room is
  active; current room bundles and principles have a 30-second maximum cache
  lifetime. A changed projection at the same version is still a change.
  Restriction metadata crosses the HTTP client intact; failed or expired
  verification removes cached shared content, without deleting server records
  or personal drafts. Superseded reads cannot restore an older snapshot.
- **Background completion is separate from queue acceptance.** A
  `background_jobs.result` receipt records a completed top-of-mind artifact
  ID/version and whether the pass changed content, held its reading, or had
  nothing to synthesize. It contains no source text. The owning worker writes
  it with completion; a pending rerun exposes no completed receipt. Status
  reads are profile-scoped. This job receipt does not replace the source
  revision/provenance contract needed for downstream evidence reconciliation.
- **Evidence material identity** records the scope, policy and content hashes
  of the source IDs a derivation read, without retaining source text snapshots.
  `signal_evidence.material` is that immutable description; null marks legacy
  lineage, not a newly verified source. A quoted answer also names
  `quote_reflection_id` (constrained to the same owner and inspiration) and
  `quote_source_hash`. A quote must occur in one actual source, never across
  concatenated answers. Source changes are checked under locks after model
  decisions and before writes. Changing/deleting a source removes copied
  quotes and generated reasons; it does not itself assert that the broader
  claim is false. Explicit support assessment remains a separate operation.
  Deleted reflection content is not retained in generated follow-up job
  payloads. Human-authored signal/entry/principle wording is not erased by
  this source-copy cleanup.
- **Support review is distinct from extraction.** A read-only review asks
  explicitly about each existing signal/inspiration link against that
  inspiration's complete current allowed material. `supported`, `unsupported`
  and `unresolved` are internal assessment outcomes, not public product states.
  Missing/duplicate/invalid verdicts, unavailable providers, incomplete source
  material and budget limits cannot authorize withdrawal. Related inspirations
  cannot supply evidence for the source being checked. Reports retain hashes,
  IDs and verdicts, not answer copies or generated explanations. Stale reports
  resolve nothing and no report alone authorizes a write. Automatic support
  assessment now runs before bounded discovery during derivation, with one
  bounded support call per attempt and reuse only for identical material,
  statement and `signal_support_reviews.policy`. A genuine unresolved answer
  remains distinct from an unavailable or malformed response; the latter asks
  the worker to retry. Explicit operator reviews can force a fresh assessment.
  Applying any review must revalidate material, statements, membership and
  prior assessments under transaction locks. `signal_support_reviews` retains metadata-only decisions,
  including unresolved checks, never withdrawn quotes or answer snapshots.
  Only explicit unsupported decisions remove a current `signal_evidence` link;
  supported decisions may restore it from current material. Discovery omissions
  and unresolved reviews do neither. `signals.support_retired_at` distinguishes
  retirement from lost support (recoverable on renewed evidence) from a human
  dismissal or a merge (never reversed by a support check). Repeated application
  of the same review is a no-op. Standing reconciliation and the downstream
  reading request commit with the evidence change, not as a best-effort callback.
- **Statement edits durably request support review.** Human signal edits and
  reverts commit wording/history, removal of the old vector, re-embedding,
  one `review_signal_support` job per existing or previously withdrawn owned
  witness, and a reading request together. This review job checks existing
  claims against current material without extraction or vector discovery. It
  has its own source/destination key and uses the same worker budget and
  current-input/claim fences. It never certifies an inspiration's full
  derivation or completes its source-processing receipt. An identical edit
  of already locked words adds no history or generation request.
- **Current support is revision-bound.** `signals.statement_revision` advances
  on every actual wording change, including change-and-revert. Evidence binds
  `statement_revision` and the allowed source's `material_revision`; artifact
  and principle citations bind the statement revision they consumed. Changed
  inputs make a link pending without deleting it or asserting the claim false.
  Only a current positive assessment or grounded new discovery renews evidence;
  new artifact generation renews its own citations. Missing legacy statement
  stamps refer only to the migration baseline (revision one), never the latest
  wording. Existing exact material identities may provide their recorded
  revision; missing material lineage is not filled with the newest counter.
  Protected wording remains readable with changed support and without stale
  generated explanation. The baseline preserves prior standing, not proof of
  historical semantic review or a completed historical repair.
  Cached support verdicts also bind the statement and material revisions;
  identical text after an intervening change cannot renew an earlier verdict.
  Entry body and principle statement revisions similarly bind citations to
  their owning words. Editing those words retains their old citation records
  as non-current lineage; regeneration can ground the new words with new
  bindings without restoring copied explanations from the previous wording.
- **Bounded review coverage continues as work, not failure.** When a source has
  more unchecked claims than one support call can cover, the coordinator queues
  `assess_signal_support` jobs of at most the review batch size. Each paid batch
  is a separately metered job, bound to material, membership and statement
  revisions. Reports explicitly name their selected claims; they cannot apply
  a verdict outside that set. Discovery waits for complete current coverage.
  Provider faults still use bounded retries, and genuine unresolved verdicts
  complete assessment without withdrawing evidence or starting a retry loop.
- **Source writes durably request learning.** Capture, inspiration edit,
  reflection save/removal and attachment finalization commit their queue rows
  in the source transaction. Enrichment rechecks the attachment resource after
  fetching and commits its cache and personal/public-only fan-out together.
  Discovery commits its reading request with its evidence changes. Worker wakes
  happen after commit and may fail without losing the saved work. Creation and
  edits share one source/destination job key; a newer request survives even an
  exhausted older attempt. Deletion locks the source, reconciles all citing
  destinations, cancels obsolete source jobs and persists reading requests in
  one transaction. None of this makes a held or unfinished reading complete;
  source-to-artifact completion receipts and full downstream fences remain
  separate requirements.
- **Generation revision** is a per-profile, monotonic invalidation token in
  `generation_revisions`, not another public reading version. Relevant source,
  evidence, statement, feedback, artifact and principle changes advance it in
  the same transaction. A room's token also covers membership/proposals and
  public member metadata; private reflection changes advance only personal
  dependencies. Generators capture the token before reading their inputs and
  lock/recheck it after model calls, before committing any output. This catches
  changes even when text changes back to its earlier wording. It stores no
  source text and does not by itself prove current-output validity or learning
  completion. Worker-driven reading/principle commits also check and lock their
  job claim; input freshness alone does not authorize a reclaimed worker.
  Principle comparisons finish before the batch transaction starts, and a
  busy human-edited principle makes generation retry rather than wait back on
  the person's row. A human edit still owns its wording.
  Worker-driven reading publication also commits its eligible principle request
  in that transaction; failed handoff rolls back publication rather than leaving
  the next layer unscheduled. This schedules principles, not certifies that they
  have already been generated.
- **Worker claims guard data writes, not only job settlement.** Capture-vector
  writes, applied support reviews, discovered evidence/signals, enrichment caches
  and pattern-comparison records check the claimed job inside their own write
  transaction. Source jobs first verify that the referenced capture/attachment
  belongs to the job's profile. Reclaimed work cannot mutate data or enqueue a
  downstream reading as part of that transaction. Valid earlier stages remain
  committed if a later stage loses its claim; a job is not one giant transaction.
  Pattern comparison prepares all judgments before its batch write, verifies
  the generation revision, and respects decisions recorded while it was waiting.
- **A job request is numbered independently of its job ID.** `request_version`
  advances when new work joins a reusable queue row; a claim carries the version
  it began with. Only successful owned settlement advances `completed_version`,
  and only through that claim's version, even when newer work is waiting. A
  retry or cadence hold is not completion. API versions are decimal strings.
  These numbers identify queue requests, not source material or artifact
  versions. Legacy completion is unverified (zero), never backfilled by guessing.
- **Personal feedback context stays in its profile.** Personal synthesis uses
  feedback on that profile's own signals and entries. Reactions to another
  profile or room remain stored for that context; they are not permission to
  fetch that target's later, potentially private wording into personal prompts.
- **A person's answers steer their own next reading, and only theirs**
  (2026-12-26; `packages/api/src/lib/person-answers.ts`, and "The person's
  answers" in `docs/generation.md`). No new column or table: the answers are
  rows that already existed. A line of the top of mind is *refused* when its
  entry is dismissed in the live reading (`top_of_mind_entries.dismissed_at`)
  or the latest verdict on its wording is `not_true`; *corrected* when the
  latest verdict carries the person's words (`feedback.correction_text`);
  *accepted* when the latest verdict is `true` or the entry is locked or
  pinned. For 30 days a refused line lowers, and never removes, the signals
  it cited (`top_of_mind_entry_signals`) and the saves it was written from
  (`top_of_mind_entries.ground_save_ids`) in the next choice, unless an
  accepted or corrected line stood on them too; the writer is shown the
  refused lines and the corrections as before and after pairs; and a newly
  written line that says a refused one again is refused in code. Every read
  is bound to `feedback.profile_id` and to the reading's own
  `top_of_minds.profile_id`, so another profile's verdict, or a verdict
  about another profile's line, cannot count. A line's words are sent only
  while its support stands and the saves of its stored pair are still in
  memory. A principle the person rewrote keeps their wording as the one
  statement every reader uses (`principles.statement`, locked); the sentence
  it replaced stays in `principle_statements` and is shown only to the
  proposer, beside their wording. All of it cascades from `profiles`.
- **Room feedback input is current member stance, not private correction text.**
  Room synthesis receives each current member's latest verdict on current room
  signal wording. Its context is bounded after per-member deduplication and
  word/access filtering. Personal free-form correction bodies remain private
  and are never copied into a room prompt.
- **Feedback belongs to the words that were judged.** `feedback.target_revision`
  binds a verdict to the signal/principle statement or entry body revision read
  when it was recorded. New writes capture that revision under the target's
  write lock; a supplied revision must match or the write is refused. Changing
  words, including changing back, does not transfer previous verdicts to the
  new wording. Unstamped legacy verdicts refer only to revision one, not the
  latest words. History remains available to its reader; current confidence,
  feedback markers, room reactions and synthesis use matching revisions only.
  A separately stored owner decision, such as keeping a principle under review,
  survives until explicitly changed; a wording change is not an implicit undo.
  Personal synthesis also excludes feedback context about unsupported generated
  targets;
  an explicitly held entry remains the person's words, not renewed proof.
  Verdict, immediate standing changes and their required reading jobs commit
  together. A failed queue insertion cannot leave an accepted but unprocessed
  correction behind.

### What a person felt at a thought (2026-12-29)

`line_reactions` (migrations 0153, 0157 and `react_to_everything`, `packages/api/src/lib/line-reactions.ts`; the five and
what each does are in `packages/web/src/lib/line-reactions.ts`). One press on home,
at whatever WAKA says there: a line of a reading, a pattern said in the first line's place, the
early guess, and since 2026-12-30 what is no top of mind (below). One row a thing, for the wording it was given to; taken back, the row is deleted.

| Column | |
| --- | --- |
| `profile_id`, `top_of_mind_id`, `entry_id` | the line; two composite foreign keys hold it to a reading of the same profile, cascade |
| `signal_id`, `hunch_id` | or the pattern, or the guess, held to the same profile, cascade |
| `thought_id`, `save_id`, `principle_id`, `asked_entry_id`, `night_id` | or the thought after a save, a memo WAKA brought up, a principle, the answer to an old question, last night's line; each held to the same profile, cascade. A check holds each row to exactly one of the eight |
| `stood` | where a principle stood when their no was acted on; taking the no back puts it there again |
| `body_revision` | the wording it was given to: rewritten since, it is not shown |
| `kind` | `moved`, `me`, `try`, `think` or `no`. A name, never the emoji |
| `feedback_id` | the yes (`me`) or no (`no`) it filed in `feedback`, cascade. A guess files its yes on the pattern under it and no row for its no, which `said-no.ts` reads here; so do a thought, an old question's answer and a night's line. Taking the reaction back deletes that answer and no other |
| `days` | days (theirs, `YYYY-MM-DD`) it stood first since, twelve at most: how every device counts the same six for `moved`, and the one return of `think` |

A line said again in a later reading is a new row with the same words, so a reaction is
found by its words, and there is one for the words however many rows hold them. Not on
the entry: a write there moves the generation revision and discards a reading being
written. A `try` is returned with the talk it began that day and what they chose in it
(`tried-today.ts`), read from the chats and stored nowhere. Returned with home and with past thoughts, exported whole, erased with the
person. `account_reaction_limits` admits 30 presses a minute and 200 an hour, apart from chats.

**What is no top of mind** (2026-12-30; `felt-near.ts` on both sides). What each face does is so of each kind:

| | moved | me | try | think | no |
| --- | --- | --- | --- | --- | --- |
| thought after a save | near for six opened days | a yes to the pattern under it, and the next writer reads it | one small thing, today | back for a day after a week | never said again; when it is also the early guess, another is written |
| a memo brought up | near | kept, and no more is claimed | the same | the same | home does not bring it up again. The memo is used everywhere else as before |
| a principle | its dot is the one said | it stays theirs, nothing is filed | the same | not said for a week, then for a day | not theirs any more, once they have left it (`/reaction/left`), and exactly as it was when taken back |
| an old question's answer | near | the next writer reads it | the same | the same | never said again |
| last night's line | near | the next writer reads it. No `verdict` is filed: an organizer sees those counted | near for today | the same | never said again |

"Near" is always behind the first line, under its own name, never first. One resting on something judged tender keeps
its face, which can still be taken back, and is not said (`tender.ts`), and the trigger that withdraws such lines leaves the ones they felt something
at. An answer or a thought that is emptied or written over takes its face with it. Only the person's own session is
told of any reaction: not an agent of theirs, a key, or a guest.

Without faces, since a face would answer something else: "Is this you?" and a question with answers under it (those are
the answer), the pair before it is found, their own words over a line, what somebody else sent, whatever asks about the
app, "Saved", and the quiet days.

### Which line home chose, and what came of it (2026-12-28)

`home_line_choices` (migration 0142, `packages/api/src/lib/line-landing.ts`,
`docs/what-lands.md`), one row each time a newly written line took the lead of
a person's own reading. Written only while `WAKA_LINE_LANDING=1`; off today. In
shadow: nothing shown reads it.

| Column | |
| --- | --- |
| `profile_id`, `top_of_mind_id`, `entry_id` | the line said; two composite foreign keys hold it to a reading of the same profile, cascade |
| `candidates` | the lines that could have led, in today's order: type, move, ground and score, never words or save ids |
| `shadow_pick` | the place in that list of the line their own past reactions would have put first (checked to be inside it) |
| `rule`, `reactions_read` | which scoring rule said so, and how many earlier reactions it had |
| `seen_at`, `opened_at` | first time the line was on screen, and was opened; kept here because a write to the entry moves the generation revision |

### What the moment after a save came to (2026-12-26)

`save_reactions` holds one row per save that got a line back, and `line` is
required there. What the moment after a save came to is kept apart from it, in
`save_moments` (migration 0130, `lib/save-moment.ts`), one row per save
whether or not a line was ever written: the first-of-its-kind line is said
from the cheap check with no model, so the promise it makes cannot depend on
the model's line.

| Column | |
| --- | --- |
| `profile_id`, `inspiration_id` | primary key; foreign key to the save, cascade |
| `outcome` | `link_with_why`, `link_only`, `first_of_kind` or `none` (checked) |
| `linked_id` | the person's own earlier save it showed; foreign key to `inspirations (profile_id, id)`, so it is always the same profile's |
| `kept` | this moment was shown as the promise kept for that earlier save (needs `linked_id`) |
| `shown_at`, `opened_at` | as the screen reported them |
| `created_at` | |

Ids, times and one closed word only: there is no column a line or a save's
words could be put in. Written when the screen reports the moment shown
(which freezes it), when the `react_to_save` job ends with or without a line,
and when the earlier save is pressed. Scope: the row and both ids are the
profile's own; the row goes with its save and with the account (cascade), and
when its save leaves memory (trigger); `linked_id` and `kept` are cleared when
the earlier save is deleted (before the delete) or leaves memory (triggers).
Not in the profile export, as the 0128 column was not. Read only by
`readSaveMoment` (to serve `keptPromise`) and by
`scripts/cohort-baseline.ts --moments` (counts, no ids).

`save_reactions.moment` (jsonb, migration 0128) is superseded: 0130 copied its
rows across (own saves in memory only; an earlier save only while it is the
same profile's and in memory), and nothing writes or reads it now. The column
and its trigger are left in place.

`closer`, `closer_to`, `closer_at` (migration 0145) are what the person said is
closer, the sentence they answered (the line, or the one under its drawing) and
when. All three or none (checked). They go with the row, so with the save, or
when its words change or it leaves memory.

### A question asked months ago, and what answered it (2026-12-29)

`asked_before` (migration 0148, `lib/asked-before.ts`), one row per question of
their reading that was on their screen. Written only while
`WAKA_ASKED_BEFORE=1`; off today.

| Column | |
| --- | --- |
| `profile_id`, `entry_id` | primary key; the entry's reading must be the same profile's, cascade |
| `body_revision` | the wording that was on screen |
| `shown_at` | when it first was: the month home names |
| `tried` | inspirations already checked against it, so no pair is read twice |
| `inspiration_id`, `span`, `sentence`, `answered_at` | what answered it: the inspiration (same profile), the words in it, what WAKA says of it. All or none (checked) |
| `next_question` | one question the person might ask next, or null |
| `said_at` | when home first said it; kept when the answer goes, so it never comes up twice |
| `closer`, `closer_at` | their own words, when it was not quite that |

**An answer goes with its inspiration.** Triggers empty those columns, and take
the id out of `tried`, when the inspiration (or an answer or attachment of it) is
changed, deleted or leaves memory. A question they refused, or talked about, is
not said by the read.

### An opened inspiration, drawn (2026-12-28; none is made since 2026-12-29)

**Nothing writes these two tables now** (`docs/generation.md`, "Nothing is drawn"). The rows
stay: they are the person's, in the export and in erasure, and the triggers below still
take them away. Only a sentence of the first is still read: for a chat begun on it
(`conversation-opening.ts`), and to take "Not quite" about it from a page left open
(`correctSaveReaction`).

`save_drawings` (migration 0143), one row per inspiration, was written the first
time the person opened it.

| Column | |
| --- | --- |
| `profile_id`, `inspiration_id` | primary key; foreign key to the inspiration, cascade |
| `outcome` | `drawn`, `none` (no picture says more than the words) or `refused` (nothing passed the checks); the last two hold no words, so opening it again never pays again |
| `spec` | things in short words, relations, one lit, one arrangement: never SVG, HTML or a position |
| `sentence`, `question` | what the picture makes visible, and what the person might ask next |
| `sources` | each thing that is something else of theirs: kind, id, and its words as drawn |
| `shows`, `shows_principles` | the inspirations and principles it shows |
| `created_at`, `seen_at` | `seen_at` null: it still draws itself once |

**It is derived, and it goes with what it shows.** Triggers delete the row
when its inspiration (or an answer or attachment of it), an inspiration in
`shows`, or a principle in `shows_principles` is changed, deleted or leaves
memory. A top-of-mind line is kept as the words it was drawn with, with the
ids of the inspirations it was written from (`under`). Erased with the account
(cascade) and in the profile export (`saveDrawings`, the drawn ones).

**A chat reply's picture** (`conversation_drawings`, migration 0144)
is the same row for the same thing drawn: the
same columns, shape, rules for being forgotten, and place in the export
(`conversationDrawings`). Its key is `profile_id`, `conversation_id`,
`message_id`, with a foreign key to that message, cascade, so it goes with the
chat. It is a table of its own because its owner is a message, and one table
with two half-empty owners could not be held to either. A row exists only where
the person asked.

### Brought in with others (2026-12-29)

A create may say `oneOfMany: true` (only with `arrivedVia: 'import'`): more notes from the same
import follow it. It is not stored. Such a save asks for no reaction and no guess, and past the first
few of a day its reading waits its turn (`brought-together.ts`, `BROUGHT_*` in `generation.md`). The
last of them is sent without it and asks for both.

**Proposed, not built: the day a note was written.** `created_at` is when it was saved, and every time
rule reads it. The smallest honest version is a nullable `written_on date`, given only by a source
that states it, shown on the opened note as "written on" and included in the export, and **read by no
time rule**. Used as `created_at` it would do harm: heat would bury a year-old note at once, one import
would look like months of sittings and could bring a reading and its principles on the first day, the
month pages would fill with days they were not here, and a phone set to another calendar order would
write wrong days nobody can see are wrong. Which rules may read it is a decision about meaning.

## Harvest candidates (before layer 1)

`harvest_candidates`, added 2026-10-15 (migration 0072). A sentence of the
person's own, picked from their work by a collector they run, waiting for
them to keep it or let it go. It is **not an inspiration** and nothing in
the four layers reads it: no extraction, no top of mind, no principles.

- **Proposed** by the human profile's own sessions, the keeper key
  included, into that profile only. Agent profiles are refused: since
  2026-08-29 agents do not write into the human's material, and the basket
  is not a way around that. At most 30 wait at once. The same sentence,
  normalised for spacing and case (`source_hash`), is proposed once.
- **Kept**: the client saves the words through the ordinary
  `POST /api/inspirations` (the candidate id is the save request id when the
  words are unchanged; corrected words are a new save with their own id),
  then `POST /api/harvest/:id/keep` records which inspiration it became.
  The basket's copy of the words is deleted; the hash stays.
- **Declined**: the words are deleted in the same write. A reason may come
  with it or once afterwards: `not_mine`, `already_kept`, `private`,
  `trivial`, `miscut`, or `other` with the person's own words in
  `reason_note` (1–280 characters, and only with `other`; migration 0073).
  The hash stays, so a refused sentence is not proposed again.
- **Lapsed**: seven days unchosen. The words, the title and the hash are
  deleted when the basket is next read; the sentence may be proposed again.

A CHECK holds that `text` is present exactly while the status is
`pending`. `context` describes where a candidate came from (tool, project,
hour, position, mode) without any of its content. Erasing the profile
erases its basket.

## Deleted inspirations (the shelf beside layer 1)

`deleted_inspirations`, added 2026-10-15 (migration 0074). Deleting an
inspiration still deletes it — the row, its evidence and every signal
reconciliation happen exactly as before — and, in the same transaction, a
copy of its words, kind, category, source, visibility, reflections and the
date it was kept goes onto this shelf under the inspiration's own id. Nothing
that reads `inspirations` has to learn to skip a deleted row.

- **Every owned profile.** A human browser session can recover its own and
  its agents' deleted inspirations, including captures with only attachments.
  Agent sessions and API keys cannot access this shelf; their deletes remain permanent.
- **Thirty days** (`DELETED_KEEP_DAYS`). Expired copies are removed on reads,
  deletes and the daily sweep; restore never finds an expired copy.
- **Routes**, human browser sessions only, scoped by optional `?profile=` to
  an owned profile: `GET /api/inspirations/deleted`,
  `POST /api/inspirations/deleted/:id/restore`, and
  `DELETE /api/inspirations/deleted/:id` (permanent removal).
- **Attachments are retained** with their metadata, transcript corrections and
  stored files in a JSON snapshot (`attachments`, migration 0080). Restore
  reuses their ids and the inspiration's original id and date. Stored objects
  remain reserved while deleted, and are swept on expiry or permanent removal
  only when no live attachment or other deleted copy references them.
- Legacy copies with `had_photo` but no attachment snapshot can restore text
  only; the UI and restore response explicitly say their attachments are gone.
- **Restore revisions never restart.** Migration 0081 retains the deleted
  source's `personal_revision` and `public_revision` as bigint floors. Restore
  advances each independently above its saved floor, even with a repeated or
  backwards clock. Exports encode these integers as decimal strings. Legacy
  copies default to zero because their old revisions were not recorded; the
  epoch-millisecond fallback remains, but cannot recover an unknown old floor.
- Signals and the reading are regenerated. Experience, decision citations and
  conversation-origin links are not restored.

Erasing the profile erases its shelf; the profile export includes it.

## Experience (layer-1 grouping)

The named ground a run of memories was gathered on (meeting decision,
2026-08-17 — deliberately **experience**, not "project": a project is a rule
scope, an experience is a stretch of lived work). One row per
`(profile, name)`, born at capture: naming an experience on a keep
finds-or-creates it in the capture's own transaction, so there is no second
birthplace to drift from.

- **An inspiration names at most one experience**, through a composite
  `(profile_id, experience_id)` FK — the same tenancy net every child of
  layer 1 uses, so a memory can never stand on another profile's ground.
- **Signals are deliberately NOT keyed to experiences.** A signal's relation
  to an experience is a fact of its *evidence* — which memories stand under
  it and where they were kept — so it is derived by joining
  `signal_evidence → inspirations → experiences`, never stored twice.
- **The lens**: `?experience=` on the inspirations and signals lists narrows
  recall to one ground; `GET /api/graph` draws
  principle → signal → experience from the same joins, statements and names
  only — capture text never crosses.

## Agent keys

The standing credential an agent profile holds (meeting decision,
2026-08-17: per-agent names and API keys). Issued and revoked by a
**human session only**; binds to an **agent profile only**; resolves through
`requireAuth` to an ordinary agent-bound session, so the access matrix and
`humanSessionsOnly` apply unchanged — a key is a way in, never a wider set
of powers once in. Only the secret's SHA-256 lands in `agent_keys`
(sessions-table posture); the secret is shown once at issue time. Revocation
is a timestamp and takes effect on the key's next request. Agent and keeper keys have
no automatic expiry; each profile can hold five live keys. Issuance counts and
inserts under its profile lock, so concurrent requests cannot exceed the cap.

## Keeper keys

The mirror credential for the person (founder ask, 2026-08-29, completing
that day's ruling: with agents unable to capture into the human profile,
the person needs a first-class way to keep from their own MCP). Same
posture as an agent key in every mechanical respect — `waka_keeper_` +
48 hex, SHA-256-only at rest in `keeper_keys`, prefix for telling keys
apart, header-only (a key in a cookie is not a credential), revocation as
a timestamp effective on the next request, issued and revoked by the
unscoped human session only (a key cannot mint its successor). What
differs is the binding and the power: it binds to a **human profile
only**, re-checked at lookup so a hand-forged row cannot re-point it at an
agent, and the session it resolves is `keyScoped` — keep and recall on the
person's own memory, nothing else (matrix section above).

**An evidence-backed pattern**: a durable distilled statement — a taste,
a theme, a tension, a belief — that cites the profile's inspirations as
evidence.

- **M:N evidence**: one signal cites any number of inspirations; one
  inspiration can support any number of signals. New inspirations
  strengthen existing signals (more evidence, higher confidence) or spawn
  new ones. Signals are *patterns*, not per-capture fragments.
  Similarity retrieves a nearby match; changed wording still needs a semantic
  judgment before sharing evidence, including above the normal attach bar.
  Negation, certainty and time scope must remain distinct. Within one reply,
  only identical wording is deduplicated before matching. Vectors whose input
  hash no longer matches the statement cannot match or suppress candidates.
  Dismissal suppresses the same meaning, not every neighboring topic. Within
  the current bounded anchor scan, identical wording takes priority and needs
  no model call. Otherwise the nearest dismissed statement above the existing
  similarity bar receives one semantic check: only `same` suppresses;
  `independent` or `opposed` continues ordinary discovery without reviving the
  dismissed signal or creating a dispute with it. Missing, malformed or declined
  judgments fail the attempt rather than inventing a verdict. All decisions
  precede source locks; current anchors and source revisions are rechecked
  before writes. Restore stops future suppression, without replaying historical
  refusals automatically. Nothing here creates a timer or periodic DB read.
  Signal wording follows the capture's language; the profile language setting
  governs the Top of Mind reading. Recording transcripts are labeled as source
  material without assuming the speaker's views belong to the profile owner.
- **Server-generated**: the background pipeline (classification,
  embeddings, the context graph) exists to produce and maintain signals.
  Those mechanisms are internal machinery; the signal is the product.
- **Human-curated**: the profile's admin can edit a signal's statement,
  merge, hide, or delete it. A human edit **locks** the signal (see the
  edit rule).
  Re-embedding loads current wording and reuses a matching model/input hash.
  After a provider call it locks and rechecks the statement and worker claim
  before changing the cache. A slow success cannot replace a newer vector;
  a slow failure cannot delete one. Only that model's mismatched cache may be
  removed, and missing output is retried through the normal bounded queue.
  A concurrent human edit takes priority over a waiting embedding writer.
- **The shareable unit**: sharing is a per-signal, per-group choice. A
  shared signal appears on that group's wall as its distilled statement.
  Its evidence (the underlying inspirations) stays private — members see
  the pattern, never the raw captures.
- **Disagreement, in three words** (no-quiet-corners Phase 5). A
  **tension** is two patterns held on purpose — both true, pulling against
  each other; it is layer-3 material, never a defect. **Contested** is an
  unresolved conflict: the three-way merge judge answered *opposed* in the
  ambiguous band, the new signal minted anyway, and an undirected
  `contradicts` pair (`signal_contradictions`) holds the dispute — both
  sides serve as contested until arbitration. Resolution comes **only from
  an owner act** — a lock, a verdict (`true` settles for the answered
  side, `not_true` against it; `partly` settles nothing), or a dismissal —
  never from evidence weight, however lopsided (founder ruling 2026-08-23,
  decision log below). The loser becomes **yielded**: a state read off the
  resolved pair at serve time, its row and evidence untouched. A state,
  never a deletion.

## Top of mind (layer 3)

The single synthesized artifact answering "what currently matters, is
believed, and is in question" — for that profile. A human profile's top
of mind is the person's ambition mirror; an agent profile's is the
agent's distilled working memory.

- Composed of **entries** (individual statements/questions/tensions), but
  the artifact is the unit: one identity, one current version, a linear
  version history. Regeneration produces a new version; nothing is
  mutated in place.
- **Profile-scoped**: generated from that profile's signals; the admin
  can edit entries (which locks them), pin, dismiss, reorder.
- **Derived, not quoted**: each machine entry connects at least two distinct
  inspirations through its cited signals and speaks the profile's selected
  language. Several signals from one original are still one inspiration.
  Mostly-copied wording (one quote of at most eight of the person's words is
  allowed), dashes and wrong-language machine entries do not survive a refresh,
  including a recorded client's `noChange` response. The writer reads the
  supporting saves themselves (bounded, rendered once by `renderSaveMaterial`);
  signals are the index the entries cite. A separate publication review checks
  the actual language and whether distinct cited originals meaningfully support
  the connection, not merely whether citations exist. Rejected replies retry
  without replacing a valid reading; human-kept wording remains exact.
  New entries must cite only signals offered from that profile; any invalid
  citation rejects the whole entry. Publication review samples across cited
  signals within its existing source budget. Cosmetic machine echoes are
  removed on generated and no-change versions; human choices remain verbatim,
  including deliberate duplicates. Signal diversity compares current wording
  hashes only within the current embedding model's coordinate space.
- **Human choices precede publication.** Proposals repeating dismissed words
  or retyping human-kept words are removed before source review. A valid first
  machine entry may fill a truly empty reading despite an incorrect
  `noChange` hint. A reading containing human edits remains a meaningful baseline.
  Semantic novelty comparison remains an inactive experiment:
  its live accuracy gate failed. Normal refreshes use exact persisted-content
  comparison; the personal prompt no longer offers `noChange`. No new schedule
  or recurring database read is enabled.
- **Never an empty first reading.** A first pass that would show nothing writes
  no version; the hunch keeps speaking. A live reading silences the hunch only
  while it shows a non-dismissed entry.
- **Current support is projected when read.** Personal current and historical
  version reads check the entire citation set against standing, owned evidence.
  A retired, dismissed, unsupported, missing or foreign-evidenced signal cannot
  support a current conclusion. Unkept machine text with any invalid citation
  is withheld, not salvaged by silently trimming its citations. Locked/pinned
  wording survives with `supportChanged`; stale generated belief/prompt text is
  cleared and only current citations are returned. Stored history is not erased
  by this projection. Public profiles apply the same rule, recheck both sharing
  flags when fetching content, and return no private identifiers or sources.
  This describes current standing, not verification of legacy lineage or proof
  that a pending source/statement edit has completed semantic reassessment.
- **A reading check does not generate.** The private version endpoint rechecks
  the displayed version with its `profileId` and `generationRevision` from one
  database snapshot. The browser rejects older snapshots, cancels on identity/
  view changes and pauses checks while editing. A failed check retains the last
  reading and offers a GET-only retry. A separate explicit reread requests
  generation. The revision orders reads; it is not a source-completion receipt.
- **Group**: generated from the room's OWN signals — distilled from the
  pooled public memories of its members (ruling 2026-08-24; previously
  from signals members shared in, whose record survives as history).
  Entries can attribute contribution. Members change it together —
  proposals and affirmations are the co-editing mechanism — and
  accepted changes create new versions.

## Principle (layer 4)

`principle_generation_steps` holds private processing receipts. Each model
dispatch records its target profile, billing profile, input/step identity and
outcome; the job link carries the billing tenant in its composite foreign key.
Completed results support bounded resumption and are not new human evidence.
A publication receipt commits with the Principle changes and supports recovery
without rewriting later human edits. Old result bodies are cleared while recent
dispatch timestamps preserve account limits. Profile erasure removes the rows;
owned profile export includes them. Reading a page does not create these steps.

**How the profile chooses, stripped of context.** A **rule** binds a
context ("≤$100 for LLM testing") and is checkable; a **principle**
survives having its context removed ("have something working before you
put more money in") and *compiles into* different rules per context.
WAKA stores the generator; captured rules are **evidence, never
artifacts**.

- **Five qualification tests**, all required for a minted principle:
  *context* (still instructs with every proper noun and number deleted),
  *directive* (prescribes the next choice; a fact about the person is a
  signal), *evidence* (cites ≥3 signals with distinct normalized statements
  from this profile's own history), *support* (dated evidence and representation in ≥1 top-of-mind
  versions), *completion* (can never be finished; anything checkable-off
  is a goal). Exact thresholds live in
  [generation.md](generation.md) and are drift-locked once implemented.
- **States**: `held` (demonstrated), `aspirational` (declared by the
  owner in their own words — locked from birth, visibly undemonstrated,
  redeemed to held when evidence arrives), `contested` (the owner's
  `not_true` verdict, or a judged conflict between two principles,
  marked as a pair). Contested stays visible; rank decides operationally
  until the owner resolves.
- **Proposed, before any state counts** (founder, 2026-12-26). A principle
  the system writes for a person is a question first: "Is this you?" It is
  *proposed* while it is minted, unlocked and has no `held_since` (no new
  column or state value; see `packages/api/src/lib/principle-proposal.ts`),
  and until the person says yes or saves their own wording it is in no
  serve but their own app's. A no keeps the row, out of every view, so the
  sentence is not proposed again. What a person already had, and what they
  declared themselves, is never asked. Details in
  [generation.md](generation.md).
- **The trade-off is kept, for the owner alone** (goal
  `principles-find-people`, phase 2). `principles.chosen_over` holds what a
  minted statement is chosen over and `principles.unless_when` its
  exception: the writer's `over` and `unless`, stored only when the
  passed-over option was grounded in the person's own saves at the mint.
  Both are null for a one-sided rule and for a declaration, and are cleared
  when the owner rewrites the sentence, because the words they were about
  are gone; a revert does not restore them. Each is at most 80 characters,
  and an exception never stands without its option (checks on the table).
  They go to the person's own app and into their own export. They are not
  in the canonical machine rendering, not in a key's or an agent session's
  read, and not in any cohort or organizer response. Among the sentences
  still waiting for an answer, the person's app asks one that kept a
  trade-off first.
- **Their own "over", beside their own words** (goal
  `principles-find-people`, phase 4). When a person rewrites a principle
  they may type what it wins over. It is stored in `principles.chosen_over`
  with `chosen_over_by_owner` true: their words, bounded only in length (80),
  checked against nothing, judged by no model and never written or suggested
  by WAKA. False means the mint grounded it in their saves; the marker never
  stands without an option (check on the table). Saving new words without
  one clears it, and reverting to the machine's sentence clears it too. It
  is served and exported exactly as the grounded one is: to the owner alone.
  Anything that needs a grounded trade-off must read the marker.
- **A principle its owner put in their cohort** (goal
  `principles-find-people`, phase 5; behind `WAKA_COHORTS=1` AND
  `WAKA_SHARED_PRINCIPLES=1`, both off). `group_principles (group_id,
  principle_id, profile_id, statement_revision, consent_version,
  consent_locale, created_at)` is the only way a cohort reads a principle.
  Composite foreign keys: the principle is the row's profile's own, and that
  profile is a current member of the group, both cascading, so leaving and
  erasure remove the row. The yes is for one exact sentence: every read joins
  the row to the principle by id, owner and `statement_revision`, so a
  rewritten sentence is shared with nobody; the rewrite and revert routes,
  and a change to what it is chosen over, delete the row as well. The yes is
  asked at the moment of sharing under its own wording
  (`PRINCIPLE_SHARE_CONSENT_VERSION`); the cohort's notice and its version
  are not involved. What crosses is the statement, `chosen_over`,
  and the sharer's name and hue; never `unless_when`, which the yes does
  not name and the read does not select (with the profile id every
  cohort payload carries beside a name, which writes the read ledger's line,
  door `principles`). Nothing else: no save, signal, evidence, date, rank,
  principle id or count. It is shown only to classmates who have a principle
  of their own standing in the same cohort, so a one-sided share is seen by
  nobody; the organizer's seat neither shares nor is shown. A disputed
  principle is not shown while the dispute stands. The person's own export
  carries their rows (`cohortPrinciples`).
  **Who chose the same way (phase 6, same flags).** The same door answers,
  under each of the viewer's own shared principles, at most three
  (`SAME_WAY_LIMIT`) classmates by name and hue: those whose own shared
  principle shares a rare word on the same side of the choice (rare: held
  in a shared principle by few of the cohort's students). A principle
  is read as two sides, what was chosen and `chosen_over`
  (`lib/principle-sides.ts`): chosen against chosen and passed-over against
  passed-over count for, chosen against passed-over counts against, so the
  opposite choice in the same words is never named. Words only, in memory,
  no vector and no model call; a principle with no `chosen_over` is compared
  with nobody; a count is never returned. Only standing shared rows are
  read, so a private principle changes no byte of the answer. No matching
  reads principles: the same comparison as a term of `readCohortAffinity`
  moved neither meetings nor pods on the pretend cohort and was taken out.
- **"I knew this" / "I hadn't seen this", about their own principle**
  (goal `principles-find-people`, phase 3). `feedback.novelty` on a verdict
  whose `target_type` is `principle` is written with or without
  `WAKA_COHORTS`: it is the owner's answer about their own sentence and is
  served to nobody else. It is asked once, after a Yes, and may be left
  unanswered (null). For every other target the door stays a cohort one.
- **Human wording survives evidence loss.** A declared or human-edited
  principle is never automatically deleted when its support changes, even
  when it was originally minted. `unsupported_at` records loss of demonstrated
  support independently of a disagreement. Without a live dispute it reads
  `aspirational`; an existing `contested` stance stays contested. Both UI and
  machine rendering disclose withdrawn support while keeping the owner's
  instruction and wording. When qualifying evidence returns, the unsupported
  mark clears without resolving a dispute or rewriting the sentence.
- **Declarations are routed, never refused.** Validation runs
  internally at declaration: what qualifies becomes aspirational; what
  is really a rule or a goal is quietly kept as an inspiration — the
  layer where it already belongs. The surface shows where the words
  landed, never a test verdict.
- **Rank is the tie-breaker.** An explicit, owner-reorderable order;
  an owner reorder is sticky (generation thereafter appends, never
  re-sorts). This is what makes the set decidable for agents.
- **Many, not one.** The mirror of top of mind: top of mind is one
  bounded artifact rewritten whole and decaying by design; principles
  are an uncapped set selected by longevity, minted per-candidate with
  merge-on-overlap. Cardinality is the structural difference between
  the layers.
- **Generation follows the evidence.** A human profile’s first Principle
  review starts when two distinct current signals, including emerging ones,
  have two independent owned inspirations. An inferred default cites both
  signals. A direct, recurring choice in the person's own words can cite one
  signal with a verified quote from one linked inspiration. Its `input_policy`
  binds the cited signal and exact inspiration revision, so losing the
  original withdraws its support. The first Principle can appear before top
  of mind. For subsequent
  principles, three active, evidenced signals and a citing top-of-mind version
  are required. A declaration also counts as the profile’s first principle.
- **First-principle history belongs to the profile.** The
  `profile_principle_history` row survives removing an individual principle
  and is erased with the profile. It identifies the principle admitted under
  the lower threshold so WAKA can keep checking its support.
- Processing a save can queue the first principle. Top-of-mind publication
  and scheduled recovery also request generation. Requests for the same
  eligible material share a job.
- **The canonical rendering is machine-facing**: one deterministic
  markdown document (rank-ordered, stable ids, a self-describing
  preamble carrying the consumption contract), served byte-identically
  to every consumer — the primary consumers are AI tools deciding on
  the person's behalf. The web view is the human's decorated reading of
  the same document. For agents acting for the human, **aspirational is
  binding**: the person's declared word governs what their agents obey;
  demonstration governs only what WAKA asserts.
- **Audit chain**: decision → principle → signals → the person's own
  captures. Agents cite principle ids in decisions they leaned on.

## The edit rule (regeneration vs. humans)

Layers 2, 3, and 4 are machine-generated *and* human-modifiable. The
conflict rule, everywhere, is: **human edits lock the entry**. (Owner
declarations at layer 4 are locked from birth — they are the owner's
words on arrival.)

- The server never rewrites a human-touched signal or top-of-mind entry.
- Regeneration may: add new signals/entries, retire *untouched* stale
  ones, and continue attaching evidence/confidence to locked items — the
  human's text is frozen, its support keeps updating.
- Unlocking is an explicit human act (revert to generated, or delete).

## Sharing and privacy, summarized

1. Inspirations: private by default. Shown to the members of a group only
   when the owner put that one save in that group (`group_inspirations`,
   per save, never automatic). The room-era `public` flag is not read for
   this. Never world-readable. Evidence never crosses, whatever group a
   capture is in.
2. Signals: private by default; shared per group by explicit choice; the
   shared surface is the distilled statement, not the evidence.
3. A profile's top of mind: account-private, unless the owner enables the
   public profile surface.
4. Group top of mind: visible to members; entries may attribute
   contributing members' shared signals.
5. Group membership is between **human profiles** for now; agent profiles
   do not join walls (revisit if a use case appears). Agents, MCP sessions
   and keeper keys are refused on every group route.
6. A talk's **notes** (`notes`) never leave their profile and are never read
   by derivation, matching embeddings or any model prompt; only a **marked
   line** (`inspiration_note_origins`), which is an inspiration, can be put
   in a group.
7. A talk's **recording** (`talk_recordings`, `talk_passages`, plan F3) is the
   program's, sent by the organizer with the speaker's yes. The speaker's words
   for a mark sit on the mark's origin row (`quote`, `quote_ko`): read only by the
   student who marked it, never by a classmate, the organizer or the layers above,
   and never as the student's own words. The sound is deleted after seven days;
   a transcript given instead (`talk_transcript_lines`: seconds and words, never
   who spoke) goes by the daily sweep after the same seven days;
   taking the recording down deletes every quote made from it.
8. Anything an agent shows to another person (a pod's line, who else kept
   this) carries a `decision_trace` proving every input was visible to that
   person.
6. Principles: account-private, **not shareable** in v1 — the group wall
   stays signals-only. Served outward only as the canonical machine
   rendering, under the profile's own credential, per the matrix.

---

## Vocabulary of record → current code

The current implementation predates this model and uses several of these
words for the wrong layer. Disposition of every existing concept:

| Canonical concept | Today in the code | Disposition |
|---|---|---|
| **Account** | `users` table | Stays the auth identity. |
| **Profile** | No entity — all data keyed `user_id` | New `profiles` table (`account_id`, `type: human \| agent`, name). Every memory table re-keys from `user_id` to `profile_id`. Public handle/visibility flags move from `users` to the human profile. |
| **Inspiration** (L1) | `signals` table (!), written by `POST /api/inspirations`; code aliases `signals`/`inspirations` for the same rows | Rename table + identifiers to `inspirations`; the alias dies. The route was right all along. Not append-only: editable/deletable with the evidence-cascade rule. |
| Capture provenance | `signals.source` (`app`/`agent`), `sessions.client` (`web`/`cli`) | `source` keeps its meaning (whose initiative). `sessions.client` is replaced by the session's **bound profile** (`sessions.profile_id`), which also subsumes the audit half of provenance. |
| Spark (removed) | `signal_sparks` (offsets, confidence, source variants incl. auto-detected, six unused analysis columns) | **Removed from the model entirely** — capture is text + attachments; salience extraction is wholly layer 2's job. Table and all spark code are deleted. Revisit only if telemetry shows extraction needs a human salience prior. |
| **Reflections** (L1 detail) | `reflections` | Kept — human-authored Q&A on an inspiration, re-keyed under profiles; input to extraction. The guided question *generator* is parked separately; the stored answers are not. |
| **Signal** (L2) | No first-class entity. Nearest machinery: `context_nodes`/`context_edges`/`context_evidence`, `signal_packets` | New first-class `signals` table: statement, confidence, lock state, share state, evidence links (M:N to inspirations). Embeddings become internal generation machinery; `signal_packets` are **deleted** (extraction reads inspirations + enrichment directly); the context-edge graph is parked. |
| Sharing flag | `signals.shared_to_groups` on the **capture** row | Moves to layer 2: per-signal, per-group. Raw captures are no longer shareable at all. |
| **Top of mind** (L3) | `top_of_mind_notes` (physical table renamed from `wow_moments`, code identifier still `wowMoments`), plus a separately computed `topOfMind` preview blob | One versioned `top_of_mind` artifact **per profile** with entries; notes table, preview blob, and the WOW→note compatibility serializer are all replaced. |
| WOW vocabulary | `wow_kind`, `why`, `belief_statement`, `reflection_question`, `reflection_guide`, `wow_score`; routes `/api/wow-moments`, `/api/wow-status` | Deleted. Native entry fields are designed for the new generator (`type`, `body`, `prompt`, `confidence` carry over from the current surface; belief statements get a deliberate yes/no as a native field, not a legacy leftover). |
| Lens boards | `top_of_mind_notes.lens` (`all`/`app`/`agent`) with separately generated per-lens boards | Deleted — superseded structurally: agent memory lives in the agent profile's own stack. `source` provenance remains on inspirations. |
| **Principle** (L4) | No entity | New `principles` + `principle_signals` tables (statement, type `value \| maxim \| stance`, state, rank, lock; M:N citations to signals); `feedback.target_type` gains `principle`. |
| **Wall** (personal) | The one-surface web UI | Concept unchanged: a profile's own surface over its layers — the principles view joins it as an always-present nav verb (the empty view teaches what a principle is and offers the declare line). |
| **Group wall** | Group rooms + feed of members' shared captures | Now shows members' **shared signals** (distilled statements), never raw captures. |
| **Group top of mind** | `group_top_of_mind_notes` (+ per-evidence `owner_user_id`), direction proposals/affirmations | Becomes the group-scoped `top_of_mind` artifact; the direction machinery is the co-editing mechanism producing new versions. |
| CLI auth | `auth-cli.ts` loopback flow, `cli_login_codes`, sessions with `client: "cli"` | Loopback flow gains a **consent + profile-selection step**; the minted session binds to the chosen profile. Per-profile scoping (read+capture vs full) is enforced from that binding. |

### API surface after the cleanup

| Route | Layer | Notes |
|---|---|---|
| `POST /api/inspirations`, `GET /api/inspirations` | L1 | Capture + private archive/recall (today's `GET /api/signals` archive behavior moves here), plus edit/delete. |
| `GET /api/inspirations/save-requests/:requestId` | L1 | Read-only reconciliation of an optional `Idempotency-Key` used on capture/answer creation. Returns only committed identity/processing metadata; missing is not proof of failure, removed is Gone. |
| `GET /api/inspirations/:id/processing`, `POST /:id/processing/retry` | L1–L3 | Personal material-to-reading progress and explicit failed-work recovery; same profile access boundary, no generation on GET. |
| `GET /api/signals` | L2 | **Repurposed**: lists the acting profile's distilled signals (statement, confidence, evidence count, lock/share state). |
| `GET /api/top-of-mind` | L3 | Returns the acting profile's single current artifact (+ version metadata). |
| `GET /api/principles`, `POST`, `PATCH /:id`, `DELETE /:id`, `POST /reorder` | L4 | Ranked set + owner curation. **No refresh endpoint** — generation belongs to the nightly cron alone. |
| `GET /api/principles.md` | L4 | The canonical machine rendering: one deterministic markdown document, byte-identical for every consumer. |
| `POST /api/harvest`, `GET /api/harvest`, `POST /:id/keep`, `POST /:id/decline` | before L1 | The harvest basket. Proposing is open to the human profile's own sessions, the keeper key included; reading and deciding are browser only. |
| `GET /api/inspirations/deleted`, `POST /deleted/:id/restore`, `DELETE /deleted/:id` | beside L1 | The deleted shelf: thirty days of each owned profile's deletes, including attachments. Human browser sessions only. |
| Cross-profile reads | L2/L3/L4 | MCP credentials read only their bound stack. Retained agent bindings never gain human/sibling memory through historical grants. |
| `/api/wow-moments`, `/api/wow-status` | — | Deleted. |

### MCP tools after the cleanup

Tools act only as the session's bound profile. New consent binds the human
profile; retained agent credentials remain isolated. The one WAKA companion
does not require creating or selecting an agent profile.

| Tool | Maps to | Notes |
|---|---|---|
| `waka_add_inspiration` (was `waka_add_signal`) | `POST /api/inspirations` | Same `source: "app" \| "agent"` contract; target profile defaults per binding (human-directed saves go to the human profile). |
| `waka_list_inspirations` (was `waka_list_signals`) | `GET /api/inspirations` | Episodic recall over raw captures. |
| `waka_list_signals` (new meaning) | `GET /api/signals` | Distilled patterns — likely the most useful recall surface for agents. |
| `waka_get_profile` | `GET /api/top-of-mind` | Only the bound profile's current artifact. |
| `waka_get_principles` | `GET /api/principles.md` | One read of the canonical markdown, no refresh/model generation on GET. |
| `waka_get_inspiration` | `GET /api/inspirations/:id` | Bounded owned current full text/reflections and safe media metadata; no object URLs or upload powers. |
| `waka_get_signal` | `GET /api/signals/:id` | Current evidence and explicit pending/unsupported/locked/conflict qualifiers. |
| `waka_get_capture_status` | save-request lookup + owned processing read | Reconcile the same request ID after an uncertain save; missing does not prove an in-flight save failed. |

New MCP captures require a stable caller-generated UUID `requestId`, sent as
`Idempotency-Key`. Replays must use the same ID and exact material. The save,
processing receipt and identity commit atomically; neither retries nor status
reads may invent completion. Old keyless clients retain their original contract.
Recall matches only current supported signals with matching embedding model,
dimensions and current statement hash, rechecked after provider HTTP. Locked
unsupported words remain available as qualified detail, not standing matches.

---

## Naming rules going forward

1. One name per concept. No aliases, no `X (a.k.a. Y)` exports, no
   physical table named differently from its code identifier.
2. The API surface is the canonical vocabulary; storage follows it (via
   migration, not via serializer shims — the shim era ends with this
   cleanup).
3. MCP tool names track the canonical nouns, renamed in lockstep with the
   API in the same change.
4. A concept that needs a new word gets added to this document first.

## Decision log

- **2026-08-15** — Three-layer model adopted (inspiration → signal → top
  of mind); layers 2–3 are WAKA-generated, human-modifiable.
- **2026-08-15** — A signal is an **evidence-backed pattern** (M:N to
  inspirations), not a per-capture extraction.
- **2026-08-15** — **Human edits lock** entries against regeneration; the
  server adds and retires around locked items.
- **2026-08-15** — Sharing moves to layer 2: walls show distilled
  signals; raw inspirations never cross accounts.
- **2026-08-15** — **Profiles are first-class**: every profile (human or
  agent) owns a full stack; one top of mind per profile. Agent profiles
  are sub-profiles of the account (schema N, product one); the human is
  admin of all of them. Supersedes the lens-board decision from earlier
  the same day.
- **2026-08-15** — Inspirations are **editable and deletable** (not
  append-only); deletions cascade through evidence links, retiring
  unsupported unlocked signals.
- **2026-08-15** — Agent sessions get **read + capture** on the human
  profile, full access only to their own profile.
- **2026-08-15** — **Credentials bind to one profile**, chosen at the
  loopback login's consent step; audit and revocation are per-profile.
- **2026-08-15** — Defaults pending a counter-case: only humans and
  agents create inspirations (no system imports); groups are between
  human profiles; agent profiles don't join walls.
- **2026-08-15** — **Sparks removed from the model** (supersedes the
  keep-spark ruling from earlier the same day): capture is text +
  attachments only; no span annotation survives. Revisit only if
  telemetry shows extraction measurably needs a human salience prior.
- **2026-08-15** — Attachments are parsed into **enrichment**: links via
  a bounded deterministic fetch (title/description/bounded text), images
  via a one-time cached vision description. Enrichment is machine
  context at layer 1, consumed by extraction and embeddings — never
  presented as the human's words.
- **2026-08-15** — Reflections are kept as layer-1 detail (cleanly
  separable from the parked question generator); `signal_packets` are
  deleted — extraction reads inspirations and their enrichment directly.
- **2026-08-15** — Generation design adopted (see the goal doc, Phases
  4–5): signals via extract → embed → match-or-mint per inspiration;
  top of mind via one whole-artifact synthesis call per debounced
  refresh; the six-cluster classification call and the keyword-bucket
  node ontology are deleted, not ported.

- **2026-08-18** — **Principles adopted as layer 4**: context-free
  directives ("how the profile chooses"), distinct from rules
  (context-bound, checkable — and stored only as evidence). Five
  qualification tests: context, directive, evidence, time, completion.
- **2026-08-18** — Principles are **many, not one**: an uncapped growing
  set selected by longevity — the structural mirror of the single
  decaying top of mind. Minted per-candidate with merge-on-overlap and
  judged conflict marking (contested pairs, rank decides meanwhile).
- **2026-08-18** — Principle generation runs **once per day at midnight
  PST and nothing else may trigger it**; state maintenance stays
  immediate. Declarations are instant, owner-made, locked from birth.
- **2026-08-18** — Declarations are **routed, never refused**: internal
  validation sends qualifying ones to aspirational and rule/goal-shaped
  ones to the inspiration archive, with no displayed test verdict.
- **2026-08-18** — The **canonical rendering is machine-facing**: one
  deterministic markdown document served byte-identically everywhere;
  the web view is the human's reading of it. For agents acting on the
  person's behalf, aspirational principles are binding as the person's
  declared word.
- **2026-08-18** — Principles are per-profile like every layer, **not
  shareable** in v1, read-only to agent sessions on the human profile,
  and surfaced under progressive disclosure.
- **2026-08-21** — Progressive disclosure **reversed** (owner decision):
  the principles nav verb is always present, empty set or not — the
  empty view is the explanation. The board header ("X's top of mind" +
  last-read) now renders only on the wall view; every other view titles
  itself.
- **2026-08-21** — **The group wall returns to the web surface** as the
  rooms views (`/rooms`, `/rooms/:groupId`): doors, join-by-code, the
  wall of shared signals, the share picker, and the co-edited group top
  of mind with the full proposal flow. The rebuild had parked the old
  rooms UI and left the web group client unconsumed.
- **2026-08-21** — **Group top-of-mind synthesis implemented.** The
  rebuild shipped `refreshTopOfMindForGroup` as an explicit
  `not_implemented` seam — walls and proposals worked, but acceptance
  never materialized and no group reading was ever generated, which this
  document had described as existing. Now true: the wall is the
  selection, member decisions are applied by code (edit locks, removal
  dismisses, addition arrives locked), citations carry per-member
  attribution, and the groups e2e asserts that acceptance materializes
  a version. Mechanics: `docs/generation.md` §"The group's top of mind".

- **2026-08-22** — **Erasure is the model's one true delete, and its blast
  radius is now named.** Account erasure deletes every version of every
  group top of mind for any group the departing member was in or whose
  artifact cites their signals (`lib/account-erasure.ts`), then the room
  regenerates clean — one member's erasure destroys the whole room's
  co-authored version history. This is the sole exception to "fading
  never deletes," recorded here so the vocabulary of record stops being
  falsified by the code it governs. **Open ruling, gated on the founder
  and counsel** (`goals/a-room-you-can-trust.md`, Phase 0b): whether a
  majority-approved entry is the room's collective speech (versions
  survive, the departed rendered nameless and groundless) or the departed
  member's personal data (the current cascade is correct). Until ruled,
  no audit-of-record claim may be made for rooms.
- **2026-08-22** — **Open ruling, recorded before any non-human mind can
  touch a room: the decline asymmetry.** Accepting a group proposal
  needs a strict majority of current members; any single member can
  decline — kill — any open proposal alone
  (`routes/groups-proposals.ts`). Proposed resolution: refusal becomes a
  counted stance like affirmation — a proposal dies when a majority
  against is assured, or on timeout — so "a member is a member" holds
  for both verbs. Gated on the founder (`goals/a-room-you-can-trust.md`,
  Phase 0c); the code keeps today's rule until the ruling lands.
- **2026-08-29** — **The keeper key ships**: a standing credential for
  the PERSON, so their own MCP can keep and recall without the browser
  consent dance — the ask that completes the same day's separation
  ruling, which had retired the last way an agent could add to the
  human's stack. Deliberately LESS than the person: the session it
  resolves is `keyScoped` (read + capture on the person's own profile,
  nothing else), so a config file on disk never holds the account's
  admin. `keeper_keys` table, `waka_keeper_` prefix, `keeperKeyMayPass`
  allowlist at the `requireAuth` chokepoint, `keyScoped` branch in the
  matrix beneath it.
- **2026-08-29** — **RULED (founder): agent-generated memory is fully
  separate from the human's.** An agent session may READ the human
  profile (conditioning) and nothing more: the capture verb on the human
  is retired, and sibling grants open reading only — capture across any
  two profiles is now exclusively the human admin's act. Nothing an
  agent saves can enter, and therefore ever move, another profile's
  inspirations, signals, or top of mind. Supersedes the 2026-08-15
  read+capture default; enforcement is the one matrix in
  `resolveProfileAccess`, so every route inherits the flip. A
  consequence recorded honestly: the confidence source-diversity bonus
  can no longer newly arise on a human profile (agent-sourced evidence
  cannot arrive there); historical rows keep counting.
- **2026-08-23** — **RULED (founder): the sibling door flips to opt-in.**
  An agent-bound session reads and captures only the profile it is bound
  to and the human's; reading a sibling agent's memory requires an
  explicit, revocable, human-granted pairing listed beside credentials.
  The open intra-account default (`resolveProfileAccess` granting every
  agent read+capture on every profile) is retired with the grant
  machinery in `goals/no-quiet-corners.md` Phase 6 — no longer
  founder-gated; the flip ships with the phase.

- **2026-08-23** — **RULED (founder): WAKA is both.** The identity
  question is answered in the plural: a world for one person and their
  minds, AND infrastructure for teams — neither is a pivot away from the
  other. Sequencing is unchanged (the personal trust core ships first;
  the team door still stands behind its hard gates — the security audit
  before hosting strangers, eyes before hands before votes), but the
  team direction is identity now, not a hypothesis awaiting pilot
  evidence to justify its existence. Pilot evidence still decides
  *pace*, never *whether*.

- **2026-08-23** — **RULED (founder): the machine never picks between two
  things it believes about you.** The register's standing arbitration
  question is closed in the strictest direction: when derivation holds
  two opposed beliefs, both stand as **contested** and resolution comes
  only from an owner act (a lock or a verdict), after which the loser
  becomes **yielded** — a state, never a deletion. No evidence weight,
  however lopsided, resolves a pair on its own; the machine may name a
  tension, never settle one. This is "the world never moves unless the
  user moved it," applied to belief. Governs
  `goals/no-quiet-corners.md` Phase 5 (contested pairs), whose design
  assumed exactly this and is now doctrine rather than proposal.

- **2026-08-23** — **RULED (founder): a sentence the room approved belongs
  to the room.** The erasure question above is closed. Erasure stays the
  one true delete for everything the person OWNS — profiles, inspirations,
  signals, sessions, uploaded bytes — and now touches nothing the room
  settled: versions, entries, settled proposals, settled stances, and door
  marks all survive as **departed marks** (their `profiles` FKs are
  `set null`; the surface reads "someone" where a name was). The name is
  what erasure removes; the fact that someone was here is the room's.
  Live hands are withdrawn in the same transaction — the erased person's
  open proposals, and their stances on anyone's open proposals, go the way
  a removed member's do — and a `left` door mark is written per seat.
  "Fading never deletes" no longer has an exception for rooms.
  Implemented in `lib/account-erasure.ts`, migration
  `0016_the_departed_keep_their_marks`, pinned by
  `lib/account-erasure.db.test.ts` on real Postgres.

- **2026-08-23** — **RULED (founder): refusal is a counted stance, not a
  veto.** The decline asymmetry above is closed, in the direction
  proposed. A "not us" is recorded per member beside the yeses
  (`group_top_of_mind_affirmations.stance`: affirmed | declined; one row
  per member per proposal, answering again replaces the answer). A
  proposal carries on a strict majority of yeses against the current
  roll, exactly as before; it falls only when the nos make that majority
  arithmetically impossible (`fallsToDeclines`: declines × 2 ≥ members —
  in a room of two, one refusal still settles the question, now as
  arithmetic rather than as a veto). The author's own decline still
  resolves alone: withdrawing your own sentence is not a veto over
  anyone else. "A member is a member" now holds for both verbs.
  Implemented in `routes/groups-proposals.ts`, migration `0015_no_veto`,
  pinned by `routes/room-decline.db.test.ts` on real Postgres.

- **2026-08-22** — **The room's record survives its members** (Phase 0a
  of `goals/a-room-you-can-trust.md`): membership events are append-only
  history (`group_membership_events` — joined/left/removed; the seat row
  remains only the current seat), removal takes votes only from open
  proposals (who carried an accepted version is history), and a deleted
  signal leaves entry citations in place with a null reference rather
  than unwriting them from past versions. Evidence quotes are now stored
  only as verified spans, labeled whose words they are
  (`signal_evidence.quote_source`: own | enrichment); the lock gained
  its promised other half as **release** (the words stand; the generator
  regains jurisdiction; releasing unsupported words retires them).

The migration itself (schema, API, web, MCP phases and gates) belongs in a
`docs/goals/` goal document that references this file — for this layer,
`goals/principles.md`.


## Embedding index migration (local preparation)

An **embedding space** is the versioned combination of provider model, exact
query/document formatting, dimensions and normalization policy. The provider's
wire model name is different from that stored coordinate-space identity. Existing
`model` keys in the two vector tables retain that identity; no row is relabeled.
Native `gemini-embedding-001` remains active. Proposed OpenRouter
`google/gemini-embedding-2` is incompatible and needs its own current-source
vectors and separately accepted threshold policy before activation. Text-only
Embedding2 preparation uses768 raw provider values, exact versioned text prefixes
and SHA256 of formatted UTF8 input; it changes no human words or existing hashes.

Three internal operational tables coordinate this transition, not new memory
layers: `profile_embedding_indexes` holds selected/building spaces, policy epochs
and a historical cutover frontier; `embedding_index_attempts` holds content-free
paid reservations/outcomes; `embedding_index_work` holds per-owned-source requested
and completed versions. No source text, query, credentials or duplicate vector
body lives in these records. Pending work is not evidence that all profile memory
is unavailable. Existing current supported signals and lexical conversation
context remain usable when another source is indexing.

Normal source/child/signal mutations coalesce current-space indexing work. A
completion proves the exact source/work/policy version before atomically writing
a vector and settling that version. It cannot clear a later edit or another
source's work. Cache hits can settle work without HTTP; deletions/ineligibility
settle without new inference. A new uncited source has durable indexing intent
independent of extraction. Bulk shadow indexing remains outside the interactive
queue; existing account limits and scheduling policy are not increased.

Initial cutover requires a complete current-hash/geometry inventory and a separate
accepted threshold policy under bounded owner fences. Ongoing coverage is derived
from per-source progress, not a sticky profile-wide dirty flag or an expensive
full-corpus scan after every job. Required current matching/suppression vectors
must not be missing when discovery decides to mint or suppress. A failed/unknown
paid request remains explicit and is not an unsafe automatic duplicate call.
Unchanged old vectors remain retained; existing source-edit/delete privacy
redaction is not relaxed. Rollback after new writes requires fresh old-space
coverage and availability, not an assumption of immediate semantic rollback.
No live data migration or route activation is authorized by this schema contract.

Discovery reservations name their actual source: `inspiration` or
`review_answer`. A review answer's ledger scope is `statement`, describing the
generated candidate input, not a stored copy of the answer. Its input hash is
the exact formatted candidate bytes; source lineage is proved separately.
Work/control rows remain capture/signal-only. A stable job request, source
material identity, policy epoch and bounded member ordinal bind each discovery
dispatch. Regenerating different wording or order cannot bypass a reserved or
uncertain dispatch. A closed dispatch family separates canonical `index` work
from generated `discovery` work. Its unresolved identity is owner/source, space,
input scope and family, independent of input hash, material version, request,
manifest or live-versus-migration purpose. Newer source words can remain held
behind an older uncertain dispatch; this does not hide other current memory. Review reservations require current owned review material,
generation/policy and live claim proofs. They are excluded from bulk indexing.

**An uncertain request ends in one more try, never in silence** (2026-12-30). Several jobs of one
person write at once after a save, and the first of them wins the row they share. A reading that
found it held used to throw its paid vectors away; when it came back, its own request counted as
uncertain, and the save was never read. In an hour of 150 people that was 0 to 1 save with four
places and 4 to 6 with eight.

- The decision waits for the row, up to about nine seconds, and is written with the vectors in hand
  (`whileBusy`). No vector is paid twice, and a question already answered ("the same pattern?", "the
  same as something they took back?") is not asked again (`answered`).
- When it still cannot be written, the run that holds the vectors gives them up (`stale`), and the
  job's ordinary next try starts clean. So does work that found its inputs moved (`InputsMovedError`),
  for the jobs that only read: `derive_signals`, `derive_review_answer`, `review_signal_support`.
- The daily sweep (`bringBackUnread`) looks at a save's reading, a review answer's, and a save's or a
  pattern's place in the index, everybody's newest before anybody's second, and goes by WHY it ended (2026-12-31). **Never read at
  all**, because the provider was out of credit, over its limit, down, or did not take our key or our
  model (`provider_credit_refused`, `provider_http_401/404/408/409/410/429/5xx`, `model_configuration`,
  nobody at the address): each day for 14 days. While it still refuses everybody, three a day ask
  whether it answers and the rest wait. **Its tries spent**, or malformed twice: once more, the next
  sweep. **Nobody knows how it ended**, or its worker died: on three days, once if it was over a week
  old. **Refused in any other way** (`provider_http_400/403/413/422`, an input too large): never, for
  that may be a refusal of the words. The words refused by the MODEL are no failure: it is judged yes.
  **One reading each a day**, at most ten things of one person, and
  it stops for the day at half a dollar, each counted high (a cent for a reading, three times the estimate). Such
  refusals of a vector are given up with the uncertain requests, or they would fill the limit
  of three and the reading would be paid for and lost. Two sweeps at once
  spend one day: each thing is taken under one lock with the day counted again, and a run that finds
  the lock held leaves. What it brings back in vain is told in one line a day, not one each.
- The same sweep writes out recordings that met a voice model that was gone (`transcription_http_404`,
  `_410`), up to 60 days back, once each, by the door of the person's own "try again". Not one that was
  deleted or left out of memory, nor one whose words they gave. At most five of one person a day, half
  of their daily hour of sound, inside the same half dollar (four cents each). Such a save is old: it
  gets no line back and asks for no new guess, as nothing older than a day does when it is read.

So a request for a vector may be paid twice. **A line may not**: `react_to_save`, the chat's reply and
the top of mind are never brought back by it. A chat's words, a save's why and the introduction themes
go on without their vector when it is missing, and need no sweep.

The proposed model2 policy is **unvalidated** and cannot activate a profile.
Its retrieval-only floor is0.80; all nonidentical matching/refusal candidates
still need a semantic judgment, regardless of cosine. Gardener candidates use
that floor but require their existing meaning judge. Model2 reading selection
does not discard claims using cosine-only redundancy. Model2 chat proposes
0.80 minimum/0.85 uncorroborated/0.90 strong/0.02 relative gap with no cosine
diversity penalty. These are bounded local integration settings for review,
not calibrated truth thresholds or an inference from the small smoke corpus.

Explicit human processing Retry may renew a definite HTTP-failed canonical
Embedding2 work version and enqueue ordinary metered work. This is not a ledger
reset: old attempts remain, and reads/background retries never renew versions.
Key-scoped/read-only/foreign sessions cannot invoke recovery. A second click
joins the newly queued work; it cannot renew a version without a definite HTTP
failure on that version. A bounded privileged signal metadata helper requires
account, source, exact work version and policy epoch. Reserved, received or
unknown outcomes block renewal across changed material, request or manifest.
Only exact current-result reconciliation can progress without another dispatch;
a lost result requires a separate explicit recovery/spending decision. No
operator is authorized merely by this source contract.

### Read-only embedding coverage (C0)

The limited-dev compiled policy `embedding2.dev-candidates.v1` selects bounded
candidates, never agreement, truth, independence or a suppression verdict. Its
task-specific retrieval floor is0.75 (chat6, recall8, related captures5), with
nearest-match/refusal semantic review and at most8 gardener pair judgments.
Owner-locked words, current evidence and mandatory reading review remain binding;
model2 cosine alone never prunes reading claims. This is a reviewed risk choice
using a small agent-authored smoke corpus, not human calibration or broad quality
proof. Native001 thresholds and missing-control defaults remain unchanged.

Cutover (C1) is a separate privileged, keyless metadata operation. Its actual
coverage core runs in one explicit READ COMMITTED transaction after sorted
exclusive owner, profile, generation and control barriers. It re-reads owned
canonical hashes, raw768 geometry, complete work/tombstone domain and frontier,
and all-manifest unresolved attempts. A C0 receipt is never its certificate.
Only exact native-before policy/epoch/generation/frontier tuples and the compiled
policy authorize the atomic cohort transition. A server whole-transaction
deadline is mandatory; unsupported servers hold without weakening that boundary.

Lost cutover acknowledgment requires fresh whole-cohort before/after tuple
reconciliation, not mutation replay. All-before cannot prove rollback while an
original invocation may still execute. An empty-profile path proves zero domain
under the same barriers before metadata enrollment. A default-off dev-only
new-human helper may enroll only a freshly inserted empty human profile in its
creation transaction. Existing logins, groups, retained stacks, production and
direct-SQL missing-control/native defaults do not change. Ongoing provider spend
and live cutover/enrollment need separate scope; shadow-build approval is consumed.

C0 verifies a bounded, owned set of current personal/public inspiration and signal
cells, including required refusal anchors and stale/tombstoned work or extra
target-space vectors. It reads the actual canonical input, formatted hash,
768 finite values with finite nonzero norm, and matching work version/outcome.
Counts, a ledger receipt or zero pending work cannot substitute for those proofs.
Oversized domains, fields, aggregate bytes, statement budgets or elapsed time
refuse rather than certify a subset. No vector normalization is performed.

The operation uses an explicit READ ONLY REPEATABLE READ snapshot. A complete
result is true for that snapshot, even if a writer commits later; it is not a
cached activation certificate. All sources, work, vectors and optional exact
manifest reconciliation are bound to one account and its owned profiles.
Foreign-manifest reconciliation refuses without returning foreign counts.
Current-vector completeness and paid-attempt/provider/invoice certainty are
separate facts; C0 neither clears an unknown attempt nor repairs data.
A single owned account/profile/target-space aggregate always reports reserved,
received and unknown attempts across all live/migration manifests, even without
optional exact-manifest reconciliation. Deleted-source attempts remain visible.
Valid source coverage can coexist with an unresolved attempt; a future cutover
must independently require this aggregate's total to be zero under its fences,
or hold for exact resolution. Neither aggregate proves billing outcome.

C0 has no provider key, HTTP, queue, wake, write or activation capability. It must
not call the shared-index-fence function, which may insert missing control rows.
Reports contain only numeric counts/closed flags; target UUIDs and frontier
metadata, if needed, stay in a private0600 artifact. Raw words, hashes identifying
individual inputs, vectors and source identifiers are never report/error fields.
The proposed sibling keyless operator requires its own exact review before any
live read. Existing paid operators, native defaults and model2 calibration holds
remain unchanged.

A future cutover must re-run this verifier under its own current exclusive
fences. Its transaction cannot inherit an old REPEATABLE READ snapshot: an
inactive-space vector edit need not advance active generation. Explicit READ
COMMITTED (fresh proof statements after fences) or another proved fail-closed
snapshot protocol is required before future activation is implemented. A lost
cutover acknowledgment requires exact before/after policy/epoch/frontier tuple
reconciliation, never activation replay based on missing stdout.
