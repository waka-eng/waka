# Privacy, security and identity: what WAKA must do, and where the code stands

Written 2026-12-27 against `dev` at `3624af75`. For the January cohort
(five students 2027-01-10, about 150 on 2027-01-23).

**Read this first.**

- **This is not legal advice.** The author is not a lawyer. Items marked
  **[LAWYER]** need a licensed Korean privacy lawyer before students join.
- **Primary legal texts could not be opened from this sandbox.** `law.go.kr`,
  `elaw.klri.re.kr` and `prighter.com` all failed to resolve, so fetching was
  stopped. Every legal statement below carries one of two marks:
  - **[S]** supported by a source found by web search on 2026-12-27 (mostly law
    firm summaries and regulator pages, read as search summaries, not in full);
  - **[P]** from the author's prior knowledge of the statute, **not re-checked
    today**. Treat every [P] as a question for the lawyer, not as a rule.
- Code statements were read directly in this worktree and carry file paths.
- No application code, consent wording or legal text was changed. No `.env`
  file was read; secrets are named only from code that references their names.

Contents: 1 ranked gaps · 2 action plan · 3 data map · 4 obligations by regime ·
5 security review · 6 identity · 7 AI-specific · 8 checklists and lawyer
questions · 9 what to tell students · 10 sources and what could not be verified.

---

## 1. Ranked gaps

### MUST before the five-person test (2027-01-10)

| # | Gap | Where | Who |
| --- | --- | --- | --- |
| G1 | **Korean readers are shown the English policy and terms.** `KOREAN_LEGAL_REVIEWED = false`, so the Korean drafts are never displayed. Students cannot agree to what they cannot read (the goal document says the same). **Since 2027-01-02:** `KOREAN_LEGAL_SHOWN = true`, EN/KO parity docs (`2027-01-02`) are shown directly to Korean readers, and the unenforceable "English overrides Korean" banner was replaced with a Korean-applicable notice (`LegalDocument.tsx`). Licensed Korean counsel sign-off still recommended before public scaling. | `packages/web/src/pages/LegalDocument.tsx`; `packages/web/src/pages/legal/*.ko.md` | founder + optional counsel |
| G2 | **The privacy policy lacks most of what a Korean policy must carry** (section 8.1): the operator's legal name, the privacy officer's name and contact, an overseas-transfer table (who, which country, what, when and how, why, how long, how to refuse), the list of entrusted processors with their tasks, concrete retention periods, destruction method, how to exercise rights, safety measures, and whether saves train AI models. It names providers only in prose and says they "may process information in the United States and other countries". Cloudflare (Turnstile) is used but not named. **Since 2027-01-02:** EN and KO policies (`2027-01-02`) now include PIPA Art. 28-8(1)(3) basis, per-processor countries/tasks/retention/privacy URLs (AWS, Neon, OpenAI, Anthropic, OpenRouter, Google/Gemini, Cloudflare Turnstile, Tiro, PostHog US/EU web-only), explicit no-AI-model-training disclosure (`data_collection: deny`), sensitive-information posture, 7-day guest expiration, voice/IndexedDB/EXIF/Hosted Remote MCP disclosures, retention & destruction schedules, Korean PIPA remedy bodies (KISA/KOPICO/SPO/Police), rights, and safety measures. Still open (founder): plug in formal legal entity name, street address, and named individual CPO when finalized. | `packages/web/src/pages/legal/privacy-policy.ko.md`, `privacy-policy.md`; Turnstile in `packages/api/src/lib/signup-admission.ts:19` | founder fills entity/CPO |
| G3 | **No act of agreement at sign-up, and no record of one.** Sign-up (password, Google, Apple) stores no policy version or time. Only the cohort notice records a versioned yes. Whether WAKA relies on consent or on "necessary for the contract" is undecided, and sensitive information and overseas transfer may each need their own separate consent. **Since 2027-01-02:** migration `0171_account_legal_consent.sql` adds `terms_version`, `privacy_version`, `legal_agreed_at`, and `age_attested_at` on `accounts` (included in `/api/export`); all sign-up flows (password, Google web/mobile, Apple web/native, guest keep) require and persist versioned agreement and 18+ attestation (`lib/legal-consent.ts`), with explicit on-screen US-storage and OpenAI / Google Gemini (OpenRouter, no-training) AI disclosure (`LegalLinks.tsx`, satisfying Apple Guideline 5.1.2(i) and Korea AI Basic Act advance notice), while returning sign-ins remain unblocked. | `packages/api/src/lib/legal-consent.ts`, `routes/auth-password.ts`, `lib/provider-account.ts`, `lib/first-visit.ts`, `packages/web/src/components/LegalLinks.tsx`; `drizzle/migrations/0171_account_legal_consent.sql` | optional counsel confirmation |
| G4 | **Age.** The terms say "만 18세 이상". Korean adulthood is 19 **[S]**, and most first-years are 18 in January. There is no age question anywhere. Separately, Google's Gemini API terms forbid use in apps "directed towards or likely to be accessed by" people under 18 **[S]**, and WAKA sends voice notes, HEIC photos and every embedding to Gemini through OpenRouter. An early-entrant aged 17 would put WAKA outside those terms. **Since 2027-01-02:** sign-up requires and timestamps an explicit 18+ age attestation (`age_attested_at`, `lib/legal-consent.ts`), and Terms of Service (`terms-of-service.md` / `.ko.md`) resolved the Korean Civil Act contradiction with an explicit minor guardian-consent clause for 18-year-olds alongside consumer-law liability carve-out (고의·중과실) and 7/30-day Terms change notice windows. | `packages/web/src/pages/legal/terms-of-service.ko.md`, `packages/api/src/lib/legal-consent.ts`; Gemini routes in `packages/api/src/lib/openrouter-http.ts:28`, `audio-transcription.ts`, `openrouter-media.ts` | closed in code; optional counsel review |
| G5 | **Provider privacy settings are optional and unconfirmed.** OpenRouter requests carry `data_collection: deny` and `zdr` only when two deploy variables are set; nothing in the repo shows they are. OpenRouter's default is `allow`, which permits providers that store prompts and may train on them **[S]**. OpenAI keeps abuse-monitoring logs up to 30 days unless Zero Data Retention is approved **[S]**; the repo's own doc says `store:false` is not ZDR. **Since 2026-12-27:** `openRouterPrivacyPreferences()` defaults every OpenRouter request to `data_collection: 'deny'` unless explicitly overridden (`lib/openrouter-http.ts:126-148`). Still open: founder verification of live provider account ZDR/DPA settings and optional `WAKA_OPENROUTER_REQUIRE_ZDR=1`. | `packages/api/src/lib/openrouter-http.ts:126-148`; `sst.config.ts` (`WAKA_OPENROUTER_DATA_COLLECTION`, `WAKA_OPENROUTER_REQUIRE_ZDR`); `docs/operations/model-routing.md` | founder confirms account settings |
| G6 | **GIF images go to an unpinned provider.** GIF descriptions use `deepseek/deepseek-v4.1-flash-1017` on OpenRouter with no provider restriction (HEIC is pinned to Google). OpenRouter serves that model from several hosts, and DeepSeek's own endpoint is in China **[S]**. A student's screenshot could be processed in a country the policy does not name. **Closed 2026-12-27:** all OpenRouter image descriptions (including GIF) are pinned to `GOOGLE_AI_STUDIO_ROUTING` with no unpinned fallback (`lib/image-description.ts:196-216`). | `packages/api/src/lib/image-description.ts:196-216` | closed |
| G7 | **Inferred sensitive information.** Saves are free text, photos and voice; principles and readings state who the person is. They can reveal belief, politics, health or sexuality, which Korean law treats as sensitive information needing separate consent **[P]**. No prompt forbids stating such an inference (prompts forbid "diagnose", not the sensitive categories). **Since 2026-12-27:** `lib/sensitive-inference.ts` and `queue/person-statement-prompts.test.ts` forbid stating or implying health, sexuality, political, religious, trade-union, ethnic, genetic/biometric, or criminal traits across person-statement prompts. Still open (`[LAWYER]`): whether separate sensitive-data consent is still required for user-entered saves. | `packages/api/src/lib/sensitive-inference.ts`, `packages/api/src/queue/person-statement-prompts.test.ts` | lawyer (consent); prompt rule closed |
| G8 | **The cohort notice is an unreviewed draft and is narrower than what the build does.** Open decisions already recorded for the founder, repeated here as findings, not changed: (a) it does not say that putting a save in and taking it out are recorded with times, nor the first time "who else" was shown; (b) it does not say reads are recorded, nor that a student can ask for that record; (c) the organizer sees names, who said yes to a pod, city and the placed words behind a pod proposal, which a student did not clearly agree to; (d) the Korean notice says "함께 보기" but the switch says "기수에 함께 두기". Not yet raised: it says nothing about AI processing of saves (matching, pods, readings), processing in the United States, or the recording and transcription of talks. **Closed 2027-01-02:** `COHORT_NOTICE_VERSION` bumped to `2027-01-02` (`lib/cohort-notice.ts`) covering placement/removal times, first "who else" view, anonymized daily read ledger in export, organizer pod city/supporting saves, US AI processing (OpenAI & Google Gemini via OpenRouter, training off), 7-day talk audio/transcript retention, teams/buses/tours (`COHORT_NOTICE_COVERS_GROUPINGS = COHORT_NOTICE_VERSION`), and accurate nameless aggregate shared-list counts (removing the contradicted `< 5` claim). | `packages/api/src/lib/cohort-notice.ts` (`2027-01-02`); `packages/api/src/lib/cohort-notice.test.ts`; roster in `packages/api/src/lib/cohorts.ts:179-215` | closed in code |
| G9 | **No named privacy officer, no breach runbook, no written rule on who may read saves.** A breach must be told to the people affected within 72 hours, and to the regulator when sensitive information or outside intrusion is involved **[S]**. Nothing in `docs/operations/` covers it. Anyone holding the database connection string or the AWS console can read every save, and nothing records that they did (the goal document says so: "reads outside the API are not in it"). **Since 2027-01-02:** `docs/operations/incident-and-breach-runbook.md` now defines the 72-hour PIPA Art. 34 response clock, containment/revocation/secret-rotation commands, notification checklist, and written staff access / break-glass rule. Still open: founder fills in the named Privacy Officer (CPO) and operator contacts. | `docs/operations/incident-and-breach-runbook.md`; `docs/operations/the-week-runbook.md`; `production-readiness.md:160-166` | founder names CPO |

### MUST before 150 students (2027-01-23)

| # | Gap | Where | Who |
| --- | --- | --- | --- |
| G10 | **No password reset and no proof of an email address.** The API cannot send mail. A student who forgets a password is locked out for good, and WAKA cannot verify a rights request that arrives by email from "the same address". With 150 people this will happen in week one. | `packages/api/src/lib/login-throttle.ts:60-75` (states it); no mail code anywhere in `packages/api/src` | engineer + founder (choose a mail provider: one more processor to disclose) |
| G11 | **Copies that outlive erasure are undocumented and one is unmanaged.** A local `pg_dump` of production sits on a developer machine; Neon keeps 24 hours of history; CloudWatch keeps 30 days; providers keep up to 30 days. The policy says only "separate retention schedules". | `docs/reviews/production-db-setup-2026-11-11.md:43-51`; `docs/operations/production-readiness.md:160-183` | founder (delete or schedule the dump) |
| G12 | **Photo metadata is never removed.** Originals keep EXIF, including GPS position, and are stored and sent to model providers as uploaded. **Since 2026-12-27:** removed before storage, in the browser before upload (`packages/web/src/lib/clean-upload.ts`) and on the share door (`routes/share-door.ts`); which way up is kept. Still open: an upload made outside the app's own pages goes straight to the file store and is not cleaned, and pictures stored before this date keep what they had. | no EXIF code in `packages/api/src`; upload path `packages/api/src/routes/attachments.ts`, `lib/share-door.ts` | engineer |
| G13 | **Talk recordings hold speakers' voices on the organizer's word alone.** `speakerSaidYes` is a checkbox; there is no record from the speaker. Students' own voice notes can also capture other people. | `packages/api/src/routes/cohorts.ts:80`; `packages/api/src/lib/talk-recordings.ts` | founder (get it in writing) |
| G14 | **University approval is unanswered.** The goal document asks whether the university needs its own approval; no answer is recorded. If outcomes are reported to the programme or studied, research-ethics rules may apply. | `docs/goals/the-week-comes-home.md:249-252` | founder asks the programme |
| G15 | **AI notice and labels.** Korea's AI Basic Act (in force 2026-01-22) asks a service built on generative AI to tell users beforehand and to mark generated output; fines are deferred for at least a year **[S]**. The terms mention AI; check that every generated line is visibly WAKA's and not the student's or a classmate's. | terms `terms-of-service.ko.md` "AI 기능"; surfaces in `packages/web/src` | founder checks screens |

### SHOULD soon

| # | Gap | Where |
| --- | --- | --- |
| G16 | Admin allow-list trusts an unproven email (the cohort route fixed the same flaw; admin did not). Latent: no deployed stage sets the list. See 5.2. **Closed 2026-12-27:** `isAdminUser` requires `account.emailVerified === true` (`lib/admin-auth.ts:46`). | `packages/api/src/lib/admin-auth.ts:43-48` |
| G17 | Account deletion needs only the word `DELETE`, no fresh proof of identity; a session lasts 30 days from its last use, 180 at most. **Since 2026-12-27:** an account with a password must give it again (`routes/auth-password.ts`, `refusalWithoutCurrentPassword`), counted by the sign-in limiter. An account with no password (Google, Apple, passkey) still deletes on its session. | `packages/api/src/routes/auth-me.ts:85-89`; `lib/auth.ts:51` |
| G18 | Saves accept any `image/*` (SVG included) and any `text/*` (HTML included). They are served from S3's own host with a five-minute link, so the app's origin is not exposed, but a file can still carry script for whoever opens it. No malware scan. **Since 2027-01-02:** active text formats (`text/html`, `text/xml`, `text/javascript`, etc., blocked 2026-12-27) and `image/svg+xml` (blocked 2027-01-02) are refused on presign and finalize (`lib/inspiration-attachment-input.ts`), and `attachmentReadOverrides` still forces `Content-Disposition: attachment` for any pre-existing stored SVG or non-safe rows. No malware scanner is wired. | `packages/api/src/lib/inspiration-attachment-input.ts` |
| G19 | The organizer's older totals have no minimum group size, so a count of one can identify a student. **Closed 2026-12-29**: held back by the outcomes report's rule (`routes/organizer-totals.db.test.ts`). | `docs/goals/the-week-comes-home.md:1590`; `/reading-totals`, `/meeting-totals` in `routes/cohorts.ts:439-460` |
| G20 | Transport headers: HSTS is 30 days without subdomains; the CSP has no `script-src`. **Closed 2027-01-02:** `PublicResponseHeaders` in `sst.config.ts` now sets a 1-year host-only HSTS (`31536000`, `includeSubdomains: false`, `preload: false`) and a full CSP with `default-src 'self'` and `script-src 'self' https://challenges.cloudflare.com` (`override: false` so `/api/auth/apple/callback`'s per-request nonce CSP is preserved). | `sst.config.ts` (`PublicResponseHeaders`), `packages/api/test/sst-config-env.test.ts` |
| G21 | One log line prints a validation error's detail for model output, which can include short model-written values. **Closed:** `parseSignalCandidates` logs only `issueShapes(parsed.error.issues)` without raw model text (`queue/gemini.ts:551-553`). | `packages/api/src/queue/gemini.ts:551-553` |
| G22 | Export omits week readings and tonight's lines (the goal document records this). **Closed 2026-12-29**: both are in it, and `lib/profile-export.test.ts` fails on a table that is neither exported nor left out with a reason. | `docs/goals/the-week-comes-home.md:1457`; `packages/api/src/lib/profile-export.ts` |

### LATER (only if the trigger happens)

- **Mobile app in the stores.** Apple: disclose and get explicit permission
  before sending personal data to third-party AI (guideline 5.1.2(i), since
  2025-11-13) **[S]**; privacy labels; in-app deletion (exists); Sign in with
  Apple (exists, `docs/operations/sign-in-with-apple.md`); a privacy manifest
  file (none in `packages/mobile/ios`) **[P]**. Google Play: deletion in the
  app and at a web link, the Data safety form, and an in-app way to report
  offensive AI output **[S]**.
- **People outside Korea signing up.** GDPR and UK GDPR, US state laws (4.4 to
  4.6). Keeping production sign-up closed except through the cohort link
  (`.github/workflows/deploy.yml:50`, default `closed`) is what keeps these out.
- **A domestic representative in Korea**, if the operator is a foreign company
  and ever passes the size thresholds or is ordered to (4.1).

---

## 2. Action plan: ten things before 2027-01-10, in order

"Code only" means an engineer can do it without a legal decision.

| # | Do this | Who | Hours | Code only? |
| --- | --- | --- | --- | --- |
| 1 | **Decide and write down who the operator is** (legal name, country, address) and **name the privacy officer** with a contact. Everything a lawyer drafts starts here. | founder | 1 | no |
| 2 | **Engage a Korean privacy lawyer** with section 8.3's questions, this document, the two policy drafts and the cohort notice. Ask for a fixed-scope review: policy, sign-up consent design, cohort notice, 18-year-olds. | founder | 2 to brief; lawyer 6 to 12 | no |
| 3 | **Turn on the strict provider settings**: set `WAKA_OPENROUTER_DATA_COLLECTION=deny` and `WAKA_OPENROUTER_REQUIRE_ZDR=1` for dev and production deploys, run the pipeline, and confirm embeddings, voice notes and HEIC still work (a strict filter can leave no provider). | engineer | 2 | yes |
| 4 | **Pin or retire the GIF route** so no image reaches a provider the policy does not name (G6). | engineer | 2 | yes |
| 5 | **Confirm each provider account by hand** and record the date and a screenshot: OpenAI (training off, retention, whether ZDR is available; accept the data processing addendum), OpenRouter (prompt logging off, training-provider setting off), Anthropic if selected, Neon and AWS (data processing terms, regions), PostHog, Cloudflare. | founder | 3 | no |
| 6 | **Add an age attestation at sign-up and at the cohort join** ("I am 18 or older", stored with time), and refuse otherwise. Whether 18-year-olds need anything more is the lawyer's (question 4). | engineer; founder decides the rule | 3 | partly |
| 7 | **Add a rule to every reading, principle and chat prompt**: never state or imply health, belief, politics, sexuality, union membership, criminal record or ethnicity as a fact about the person, with a test on recorded outputs. Wording of prompts is product, not legal text. | engineer | 4 | yes |
| 8 | **Write a one-page incident and breach runbook** in `docs/operations/`: who decides, the 72-hour clock, how to reach students (the join roster), what to tell them, when to tell the regulator, how to revoke sessions and rotate `JwtSecret`. And a one-paragraph access rule: who holds the database string and AWS console, that saves are never opened, and where an exception is written down. | founder + engineer | 3 | no |
| 9 | **Close the cohort notice decisions** (G8) with the lawyer's wording, bump `COHORT_NOTICE_VERSION`, and have the founder read the Korean. Then publish the reviewed Korean policy and terms and set `KOREAN_LEGAL_REVIEWED` in the same change. | founder + lawyer; engineer ships | 4 + lawyer | no |
| 10 | **Record agreement at sign-up** in the shape the lawyer chooses (policy version, time, and any separate items), and show the Korean documents on the sign-up screen. | engineer | 4 to 6 | after 2 |

Next, before 2027-01-23: password reset by email (G10), delete or schedule the
local database dump and write the retention table (G11), strip photo metadata
(G12), speaker consent in writing (G13), the university's answer (G14), the
admin allow-list check (G16).

---

## 3. Data map (from the code)

### 3.1 What is held, where

Storage: Postgres at **Neon**, production branch in **AWS us-east-1 (United
States)** with a 24-hour history window (`docs/operations/production-readiness.md:171`).
Files in a private **S3 bucket in us-west-2 (United States)**; API and worker on
**AWS Lambda in us-west-2** behind CloudFront (`sst.config.ts`, `AWS_REGION`).
A second bucket, "Vault", is retired but still exists.

| Data | Table or place | Notes |
| --- | --- | --- |
| Email, password hash (bcrypt), Google/Apple subject id, verified-at time | `accounts` (`db/schema-accounts.ts`, `schema-apple-sign-in.ts`) | Apple tokens are not kept |
| Name, avatar link, language, public handle, public-page switches | `profiles` | Google's picture link is re-read at each sign-in |
| Sessions: token hash, device label ("Chrome on macOS"), expiry | `sessions` | hash only; label is coarse by design (`lib/session.ts`) |
| Passkeys | account passkeys table | public keys |
| Keys for tools and the phone Shortcut | `keeper_keys`, `agent_keys` | hashes only |
| Failed sign-in counters | `login_failures` | keyed by HMAC of address and network source, not the raw values |
| **Saves**: text, kind, visibility, times | `inspirations` | the core personal content |
| **Whether WAKA leaves a save alone**: yes, no or not judged, with the revision and the hash of the words it was read of | `inspirations` (`tender`, `tender_revision`, `tender_text_hash`) | derived by the calls that already read the save, and a word list; a yes can be read as health or grief data, so it is treated as the most sensitive thing kept; in no route's answer and no cohort view; the export says it in plain words; judged again when the words change; erased with the row |
| **Photos, files, voice notes, links**: object key, type, size, link preview, fetched page text, image description, **transcript** | `attachments`, `attachment_objects`; bytes in S3 under `profiles/<id>/attachments/` | originals kept, EXIF included |
| Deleted saves for 30 days | `deleted_inspirations` | swept daily (`lib/deleted-shelf.ts`) |
| Answers to WAKA's questions | `reflections`, review tables | |
| **Derived**: signals and their evidence, top of mind and its versions, **principles** and their statements, hunches, week readings, tonight's lines | `signals*`, `top_of_mind*`, `principles*`, `hunches`, `week_readings`, `tonight_lines` | statements about the person |
| **What WAKA drew of an opened inspiration**: short words, relations, a sentence, a question; ids of the inspirations and principles shown | `save_drawings` | derived; deleted when anything it shows is changed or deleted; in the export; erased with the account |
| **Which of WAKA's questions were on their screen**, and what answered one later: when, a sentence, the words it rests on, the id of the inspiration, their own correction | `asked_before` | only while `WAKA_ASKED_BEFORE=1` (off today; the policy must say it first); the answer is emptied when its inspiration is changed or deleted; own session only; in the export; erased with the account |
| **Embeddings** (768 numbers per save or signal) | embedding tables (pgvector) | derived from save text |
| **Chat** with WAKA, its attachments | `conversations`, `conversation_messages` | |
| Feedback: true / partly / not true, knew / new | `feedback`, `save_reactions` | |
| Cohort: membership, **consent (notice version, language, time, withdrawal)**, schedule, which saves are in the cohort | `groups`, `group_members`, `group_consents`, `group_moments`, `group_inspirations` | |
| Cohort records: each put-in and take-out with time and reason; first showing of "who else"; nameless counts of declines and erasures | `group_placement_events`, `who_else_first_shown`, `group_tallies` | append-only |
| **Read ledger**: whose data, who read, seat, door, day | `group_read_ledger` | ids and a time, never words |
| Pods: opt-in, city (free text), proposals, steps, "we met" | `pod_*`, `meetings` | |
| **Which team, bus and tours a student said are theirs** | `cohort_grouping_members` | their own word, changed or taken back whenever they like; served to nobody else: the organizer has how many picked each, and none while a number would point at 1 to 4 people; used to suggest who to meet and to know which tour a save was made on; in the export; deleted when they leave or are erased. The notice (`2026-12-29-draft-3`) does not say it yet |
| The program's teams, buses and tours, and which moment of the schedule is for one | `cohort_groupings`, `group_moments.grouping_id` | the organizer's names for them; no student's name |
| **Who WAKA suggested to whom**, each one's own answer, and the chance to meet the pair was chosen for: a moment on the schedule, or an evening | `cohort_meetings` | a pair is told to the two of them; an answer to its writer only, until both say yes; the chance is served to nobody |
| Talk recordings and transcripts | `talk_recordings`, `talk_passages`, `talk_transcript_lines`, S3 | speakers' voices, or their words with times and no speaker labels (a student's question, or a name said aloud, can be among them). The sound and the whole transcript go after 7 days (the transcript by a daily sweep, so up to a day later); quotes on marks stay until taken down or the save is deleted |
| Tool access records | `consultations`, `mcp_reads` | what a connected tool read |
| Background jobs and model spend | `background_jobs`, `cohort_model_spend` | payloads hold ids |
| First-visit guests | `accounts` with `guest_expires_at` | erased after a week |

### 3.2 Who receives it

| Recipient | Country | What it gets | Why | Setting in code |
| --- | --- | --- | --- | --- |
| Amazon Web Services | US (us-west-2; CloudFront worldwide; certificates us-east-1) | everything in transit; files; logs | hosting | private bucket, 5-minute signed links |
| Neon | US (us-east-1) | the whole database | database | TLS required (`lib/db.ts`) |
| OpenAI | US | save text, chat, fetched page text, PNG/JPEG/WebP images, saves of cohort members for readings | default text and vision model | `store:false`, no tools (`lib/openai-http.ts:27`); 30-day abuse logs remain |
| Anthropic | US | same, when `WAKA_GENERATION_PROVIDER=anthropic` | alternative model | per-stage switch (`infra/hosted-generation.mjs`) |
| OpenRouter, then Google AI Studio (Gemini) | US and wherever Google processes | **all embeddings' source text**, **voice notes (audio)**, HEIC/HEIF photos | embeddings, transcription, HEIC | provider pinned to Google, no fallback (`lib/openrouter-http.ts:28-33`) |
| OpenRouter, then an unpinned host | unknown | GIF images | description | **not pinned** (G6) |
| Google (sign-in) | US | the fact of sign-in; WAKA receives id, email, name, picture | sign-in | scopes `openid email profile` only (`routes/auth-google.ts:93`) |
| Apple (sign-in) | US | same shape | sign-in | no tokens kept |
| Cloudflare Turnstile | US/global | browser signals and IP during the human check at sign-up | abuse prevention | only when `WAKA_SIGNUP_ADMISSION=turnstile`; **not in the policy** |
| Tiro (`api.tiro.ooo`) | Korea | read-only admin fetch of workspace/recording lists, non-locked transcript paragraphs, and optional summary hints; no student saves are ever sent to Tiro | admin talk-to-cards extraction | only when `TIRO_API_KEY` is configured (`lib/tiro-client.ts`); speaker consent in writing (G13) still applies before forwarding talk text to the model |
| PostHog | US or EU host | screen name and error category (with the name and place of our own built file) with a random in-memory id; no person profile, no IP, no recording | product health | production web only (`packages/web/src/lib/analytics.ts`) |
| Discord | US | alert codes and counts | operations | no personal content by design (`docs/operations/the-week-runbook.md`) |
| Sites a student links | anywhere | a request from WAKA's server for the page | link preview | guarded fetch (5.6) |
| Cohort members and the organizer | Korea | saves a student placed, with the student's name; organizer: roster and pod proposals | the cohort | read ledger in front of every door |
| A student's own connected tools | wherever they run | what the key allows | the student's choice | scoped keys (`lib/middleware.ts:74`) |

### 3.3 How long, and how it is deleted

**One save deleted** (`routes/inspirations-deleted.ts`, `lib/deleted-shelf.ts`):
the row moves to `deleted_inspirations` for 30 days, then the daily sweep
removes it and its S3 objects (all versions in production,
`lib/attachment-version-purge.ts`). Derived rows cascade from the save.
Covered by `inspirations-deleted.db.test.ts`, `inspiration-review-removal.db.test.ts`,
`signal-delete.db.test.ts`.

**Account erased** (`DELETE /api/auth/me`, `lib/account-erasure.ts`): S3 objects
first (the rows are the inventory), then one transaction deletes the account
and everything that cascades from its profiles: saves, attachments, reflections,
embeddings, signals, principles, top of mind, chats, cohort seats, consents,
placement events, the person's lines in the read ledger, keys, sessions, jobs.
A group's settled record stays with the name removed (stated in the policy).
A cohort keeps one nameless count. Covered by `account-erasure.db.test.ts` and
`routes/profile-deletion.db.test.ts`. This is strong work.

**What erasure does not reach** (must be stated in the policy, G11):

| Copy | Lives for | Source |
| --- | --- | --- |
| Neon history | 24 hours | `production-readiness.md:171` |
| CloudWatch logs (no save text by design) | 30 days; alarms 14 days | `sst.config.ts` `logging.retention` |
| OpenAI abuse-monitoring logs | up to 30 days **[S]** | OpenAI data controls page |
| Anthropic | 30 days standard **[S]** | Anthropic retention page |
| Google via OpenRouter | "a limited period" **[S]**, length not confirmed | Gemini API terms |
| OpenRouter | not stored unless prompt logging is on **[S]** | OpenRouter docs |
| Local `pg_dump` of production | **no schedule** | `production-db-setup-2026-11-11.md:43-51` |
| S3 non-current versions | about a day (lifecycle set by hand, not in code) | `production-readiness.md:178-183` |
| What classmates or a connected tool already copied | theirs | stated in the policy |

**Export** (`GET /api/export`, `lib/profile-export.ts`): one JSON bundle of the
person's own rows, consents, placement events and read-ledger lines (reader
shown as a seat, not a name). It leaves out vectors, sessions and keys, other people's
content and file bytes; every table left out is named with its reason in
`LEFT_OUT`. It is read in parts, so no archive is too large. Proven by
`routes/export.db.test.ts` (every row of the profile, none of another's).

**Logs, analytics, error tracking.** Server logs print error names, codes,
model names and token counts, not content (110 log calls read; one exception,
G21). There is no error-tracking service. PostHog receives two event shapes
rebuilt from scratch (`sanitizeAnalytics`).

---

## 4. Obligations by regime

### 4.1 Korea: Personal Information Protection Act (PIPA)

**Does it apply?** Yes. WAKA is offered in Korean to people in Korea, and PIPA
reaches foreign operators that do so **[S]**. If the operator is a Korean
person or company it applies directly.

| Rule | What it asks | For a product this size | Gap |
| --- | --- | --- | --- |
| Lawful basis and consent (Arts. 15, 22) **[P]** | Collect on consent or another basis such as necessity for a contract; when consent is used, each item is shown separately and optional items are not forced | Lawyer chooses: contract necessity for the core service, consent for the rest. Either way show the Korean policy at sign-up and keep a record | G1, G3 |
| Sensitive information (Art. 23) **[P]** | Belief, politics, health, sexual life and similar need a separate consent | A separate, plain item at sign-up or first save, and a prompt rule that WAKA never states such an inference | G7 |
| Children under 14 (Art. 22-2) **[P]** | A parent's consent | Not offered to under-14s; say so and attest age | G4 |
| Minors aged 14 to 18 | PIPA itself sets no rule above 14 **[P]**, but under the Civil Act an 18-year-old is a minor and a contract without a parent's consent can be cancelled **[S]** | **[LAWYER]**: does a free service's terms need parental consent for 18-year-olds, or only the removal of "must be able to contract"? | G4 |
| Overseas transfer (Art. 28-8) **[S]** | Either separate consent after telling the person the transfer details, or, for entrusted processing and storage, disclosure of those details in the policy. The details **[P]**: items transferred; country, time and method; recipient's name and contact; recipient's purpose and retention period; how to refuse and what refusing means. The regulator fined a large company in January 2025 for not disclosing entrustment and overseas transfer **[S]** | A table in the Korean policy with one row per recipient in 3.2. Onward transfer (OpenRouter to Google) is covered too **[S]** | G2, G6 |
| Entrusted processing (Art. 26) **[P]** | A written contract with each processor and public disclosure of who does what | Accept each provider's data processing terms and keep copies; list them. Since April 2026 the regulator's drafting guide lets frequently changing processors be listed by type **[S]** | G2, plan step 5 |
| Entrustment or third-party provision? | A provider that uses data for its own purposes (training) is not a mere processor **[P]** | Keep every provider on no-training terms so all of them stay processors | G5, G6 |
| Privacy policy contents (Art. 30) **[S]** | Listed matters including the officer's contact and the overseas-transfer basis and details; the 2026 guide adds whether inputs train AI and how to refuse **[S]** | Section 8.1 | G2 |
| Privacy officer (Art. 31) **[S]** | Designate one; name in the policy. Small operators: the owner may serve **[P]** | The founder, named | G9 |
| Domestic representative (Art. 31-2) **[S]** | Foreign operators above KRW 1 trillion revenue, or 1 million Korean users a day, or when ordered | Not triggered at 150 users. Only relevant if the operator is foreign | none now |
| Safety measures (Art. 29 and the regulator's standard, notice 2023-6) **[S]** for existence, **[P]** for content | Internal management plan, access control, encryption of passwords and of data in transit, access records, malware protection, physical safety. Small operators get lighter duties **[P]** | Section 5 maps the code. Missing: the written plan and access records for staff | G9 |
| Breach notice (Art. 34) **[S]** | Tell affected people within 72 hours; report to PIPC or KISA within 72 hours when 1,000 or more people, sensitive or unique-identifier information, or outside intrusion is involved. Since 2026-09-11 notice is due even when a breach is only possible, and the chief executive carries final responsibility **[S]** | One page: plan step 8 | G9 |
| Retention and destruction (Art. 21) **[P]** | Destroy without delay when no longer needed; state periods | Section 3.3 already does most of it; write the table | G11 |
| Dormant accounts | The one-year rule was repealed in September 2023 **[P]** | Nothing required; decide an inactivity rule if wanted | none |
| Rights: access, correction, deletion, suspension, portability (Arts. 35 to 37, 35-2) **[P]** | Answer requests, normally within 10 days | Export, edit, delete and erase exist in the app; add the request channel and the officer's contact | G2, G10 |
| Automated decisions (Art. 37-2) **[S]** | For fully automated decisions: explanation and review on request, and refusal when rights are significantly affected | Pods are approved by a person, so they are not fully automated. "Who else" and meeting suggestions are automated but are suggestions. Describe the matching in the policy anyway | low; note in policy |
| Penalties | Up to 3% of revenue, 10% for serious or repeated breaches; fines up to KRW 30 million for late breach notice **[S]** | | |

**Network Act.** Mostly folded into PIPA in 2020 **[P]**. Still relevant: rules
on advertising messages (WAKA sends none) and, for a mobile app, notice and
consent for device permissions such as camera and microphone **[P]**. The
location and credit information acts do not apply: WAKA asks for no location
(`Permissions-Policy: geolocation=()`), though photo metadata can carry it (G12).

### 4.2 Korea: AI Basic Act (in force 2026-01-22)

**Applies?** Probably, as a business offering a service built on generative AI;
the transparency guide puts the duty on AI businesses, including those that use
a model to offer a service **[S]**. Whether calling a model by API makes WAKA
such a business was not confirmed in any source found. **[LAWYER]**

- **Rule [S]:** tell users in advance that the service runs on generative AI
  (terms or on screen both count), and mark generated output. Exempt where AI
  use is obvious. Fine up to KRW 30 million, deferred for at least a year.
- **For WAKA:** one sentence in the Korean terms and on the sign-up or join
  screen; a consistent mark on readings, principles, tonight's line and chat.
- **Gap:** G15. WAKA is not "high-impact AI" on any reading found (it makes no
  decision about admission, grades or employment), but pods chosen for students
  inside a university programme are close enough to ask. **[LAWYER]**

### 4.3 Model and platform terms

| Provider | Term | Applies | Gap |
| --- | --- | --- | --- |
| Google Gemini API (reached through OpenRouter) | No use in apps directed to or likely accessed by under-18s; paid tier not used to improve products **[S]** | Yes, for embeddings, audio, HEIC | G4. Also confirm OpenRouter's pass-through terms **[not verified]** |
| OpenAI API | Not trained on by default; 30-day abuse logs; ZDR by approval; extra safeguards when serving under-18s; no under-13 data without ZDR **[S]** | Yes | G5; users must be 18+ or safeguards documented |
| Anthropic API | 30-day retention, no training without permission, ZDR option; minors only with safeguards and an AI disclosure **[S]** | When selected | same |
| OpenRouter | Default lets data-collecting providers serve; `deny` and `zdr` restrict; its own prompt logging is opt-in **[S]** | Yes | G5, G6 |
| Google sign-in | Basic scopes need brand verification with a privacy policy and home page on the app's domain; Google blocks sign-in inside embedded browsers such as KakaoTalk's **[S]**. Limited Use rules attach to sensitive and restricted scopes, which WAKA does not ask for **[S, partly]**. An app left in "Testing" is capped at 100 named users **[P]** | Yes | **Check the consent screen is "In production"** before 150 students; email sign-up stays the first door in KakaoTalk (already planned) |
| AWS | Shared responsibility: AWS secures the infrastructure, WAKA its configuration and data **[P]** | Yes | bucket versioning and lifecycle are set by hand, not in code (`production-readiness.md:183`) |

### 4.4 GDPR and UK GDPR (only if someone in Europe uses it)

**Applies?** Not to a Korean cohort. It would if WAKA were offered to people in
the EU or UK; being reachable from there is not enough **[P]**. A Korean
student travelling in Europe is an edge case. **[LAWYER if sign-up opens]**

If it applied: explicit consent for special-category data, which saves can
contain (Art. 9); a data protection impact assessment for this kind of
profiling (Art. 35); processor contracts (Art. 28); a transfer tool for the US
(Art. 44 onward); an EU representative (Art. 27); rights including objection
to profiling (Arts. 21, 22). The EU AI Act's duty to tell people they are
talking to an AI has applied since 2026-08-02 **[S]**. **Gap:** none while
production sign-up stays closed to the cohort link. Keep it closed.

### 4.5 United States

- **COPPA** (under 13): applies to services directed to children or that know
  they hold a child's data **[P]**. Not directed; the age attestation covers it.
- **CCPA/CPRA:** thresholds are about USD 26.6 million revenue, 100,000
  California consumers, or half of revenue from selling data **[S]**. Not met.
  Other state laws have similar size tests **[P]**.
- **CalOPPA:** any site collecting personal information from Californians needs
  a visible privacy policy with an effective date and a Do Not Track statement
  **[P]**. The policy exists; it has no Do Not Track line. Low.
- **FTC Act:** the policy's promises are enforceable against a US company
  **[P]**. This is why "saves are never used to train models" must be true
  before it is written (G5, G6).

### 4.6 FERPA

**Applies?** Very likely not. FERPA binds schools that receive funds from the
US Department of Education, and protects records the school keeps **[S]**. A
Korean university is outside it unless it takes part in a US federal student
aid programme (some foreign universities do; not checked for this one) **[P]**.
Even then, what a student types into WAKA is not the university's record. It
would matter only if the university handed WAKA a roster or grades, or if the
organizer acted as the university's agent. Today students join by link and
give their own name (`routes/cohorts.ts:176-195`).

**Who is the organizer in law?** In the code the organizer is a WAKA account on
an allow-list (`WAKA_COHORT_ORGANIZERS`), described as "the founder as
organizer". If the organizer is WAKA's own staff, there is one controller. If a
university employee ever takes the seat, the university becomes a recipient of
students' names, consent times, pod answers and placed words, which is
third-party provision needing its own consent. **[LAWYER]**

### 4.7 App stores

See "LATER" in section 1. Nothing blocks the web launch.

---

## 5. Security review

Baseline: the OWASP ASVS level 1 and 2 items that matter here, and Korea's
safety-measures standard. Overall the implementation is careful and unusually
well explained; the gaps are organisational more than technical.

### 5.1 Sign-in and sessions

| Item | Finding | Where |
| --- | --- | --- |
| Passwords | bcrypt cost 10, 8 to 72 bytes, no composition rules | `lib/auth.ts:56-72`, `lib/password-policy.ts` |
| Guessing | 10 failures per address per 15 minutes, device-cookie exemption so the owner cannot be locked out; counters keyed by HMAC | `lib/login-throttle.ts:160-193`, `db/schema-login-failures.ts` |
| Sessions | HS256 JWT, httpOnly + Secure + SameSite=Lax cookie; a server row holds only the token's hash, so sessions can be revoked and listed; the row ends a session 30 days after its last use and 180 days after it began (since 2026-12-29; before, 30 days after it began), a connected tool's 30 days after it began; a password change ends other sessions | `lib/auth.ts`, `lib/session.ts`, `routes/sessions.ts`, `routes/auth-password.ts:594` |
| Secrets | SST secrets (SSM), linked per function; model keys not given to web, cleanup or monitoring | `sst.config.ts`; `docs/operations/model-routing.md` |
| Rotation | `JwtSecret` also keys the sign-in counters and OAuth cookies; rotating it signs everyone out. No written procedure | `routes/auth-google.ts:106`; G9 |
| Google | state cookie, PKCE, `aud`/`iss`/`exp` checked, `email_verified` required, token fetched server to server | `routes/auth-google.ts:286-330, 398-484` |
| Account takeover by pre-registration | handled: when Google or Apple proves an address that a password account never proved, nothing changes and nobody is signed in until the password is typed once (everything is kept, the provider is linked) or they come in without it (the password and everything it minted are dropped). The waiting state is a signed 10-minute httpOnly cookie tied to one identity and one account; wrong passwords count in the sign-in limits | `lib/password-first.ts`, `lib/account-reproof.ts`, `lib/provider-account.ts` |
| Email verification, reset | **none** | G10 |
| New accounts | production default `closed`; Turnstile mode available; hourly ceiling | `lib/signup-admission.ts`; `.github/workflows/deploy.yml:50` |
| Cross-site requests | same-origin API under `/api`, Lax cookie, JSON bodies; native app must use a bearer token and is refused if it sends a cookie | `lib/mobile-cors.ts` |

### 5.2 Authorization

Every route resolves the acting profile from the session and checks the target
through one function (`resolveProfileAccess`, `lib/middleware.ts:307`). Sampled:
attachments (`routes/attachments.ts:501-527`, owner account only, even for
cohort-visible saves), export, conversations (person at a browser only),
cohorts (seat checked on every door; organizer doors need the owner seat,
`routes/cohorts.ts:414-417`). Tests that prove scope on payloads and on SQL:
`profile-boundary-contract.db.test.ts`, `export.db.test.ts`,
`agent-boundary.db.test.ts`, `mcp-profile-binding.db.test.ts`,
`read-ledger.db.test.ts`, `organizer-reads.test.ts`, `lib/read-ledger-scope.test.ts`,
`lib/cohort-sharing-scope.test.ts`, `pods.db.test.ts`, `meetings.db.test.ts`,
`tonight-line.db.test.ts`, `lib/guest-scope.test.ts`. Responses are `no-store`
(`index.ts:103-109`), which closed a real shared-cache leak.

**One latent flaw worth fixing today (G16).**
`packages/api/src/lib/admin-auth.ts:36-42`: `isAdminUser` grants admin when the
session's account email is on `WAKA_ADMIN_EMAILS`, without checking that the
address was ever proven (`accounts.email_verified_at`). A password sign-up
proves nothing, so anyone who registers an allow-listed address before its
owner does becomes admin. The cohort route already guards against exactly this
(`routes/cohorts.ts:165-170`, "security audit, 2026-12-23"). It is not live:
`sst.config.ts` passes no admin list to any stage, admin routes exist only on
the dev stage, and they return job metadata, not saves
(`routes/admin-background-jobs.ts:113-135`). Fix: require `email_verified_at`
in `requireAdminUser`, as the cohort route does.

### 5.3 Encryption

In transit: TLS at CloudFront with HSTS; Postgres over TLS (`lib/db.ts:99`);
S3 over HTTPS. At rest: S3 encrypts new objects by default and Neon encrypts
storage **[P, not verified today]**. Nothing is encrypted at the application
level, so the database holder can read everything (G9).

### 5.4 Files

Signed upload links last five minutes and pin type and size (25 MiB, six per
save); keys are made by the server under the uploader's profile; the bucket is
private and a test fails if it is ever made public
(`packages/api/test/sst-config-env.test.ts`, described in `sst.config.ts`).
Downloads are owner-only signed links. Gaps: G12 (metadata), G18 (SVG, HTML,
no scan). The Shortcut door checks the bytes themselves (`lib/share-door.ts:28-33`).

### 5.5 Links (server-side request forgery)

Strong. Scheme allow-list, no credentials in URLs, every DNS answer checked
against private, loopback, link-local (cloud metadata), carrier-NAT and IPv6
forms including IPv4-mapped, the connection pinned to the checked address,
redirects followed by hand with the same check per hop, size and time caps
(`lib/signal-enrichment.ts:230-370, 381-480`). The only exemption is a variable
no deployed stage sets. Minor: 192.0.0.0/24 and 198.18.0.0/15 are not listed.

### 5.6 Prompt injection and model output

Saved pages and transcripts are fenced as data with per-section closers and a
test that forbids hand-rolled delimiters (`lib/prompt-fence.ts`,
`prompt-fence.test.ts`). Models have **no tools**, no streaming, and strict
JSON parsing; a model can only produce text that is stored and shown. The web
app never renders model text as HTML (no `dangerouslySetInnerHTML` in
`packages/web/src` or `packages/admin/src`). Remaining risk: a hostile page
could steer what a reading says about the person, or, in a cohort, a
classmate's placed text could steer a pod line others read. That is a content
risk, not a breach.

### 5.7 Limits and spend

Sign-in throttle, sign-up ceilings, upload quotas (`lib/attachment-uploads.ts`),
chat and recall limits (`lib/chat-rate-limit.ts`, `lib/recall-budget.ts`),
per-account and per-cohort model ceilings that hold work without refusing a
save (`lib/model-budget.ts`, `COHORT_MODEL_CEILING_USD`: USD 1 and USD 35 a
month, set 2026-12-27 on the founder's behalf (not yet reviewed by them); since then a model call made while answering a
signed-in request is refused at a ceiling too, `lib/model-spend-meter.ts`).
They cover cohort members while `WAKA_COHORTS` is on. Provider
invoices have alerts, not a hard stop (`docs/operations/model-routing.md`).

### 5.8 Logging, backup, admin, dependencies, incidents

- Logs: content-free by habit (3.3); 30 days. No test enforces it.
- Backup and restore: exercised once on synthetic data; 24-hour window;
  recovery time not measured (`production-readiness.md:171-176`). A day of
  saves could be lost. The founder should decide whether 24 hours is enough
  for the week.
- Admin and audit trail: no admin can read saves through the app. Direct
  database and console access is unlogged at WAKA's level (G9).
- Dependencies: `pnpm audit --prod` on 2026-12-27 reports **no known
  vulnerabilities**. The full audit lists 37 (3 critical, 26 high), all in
  build and deploy tooling, up from 2 on 2026-10-26
  (`docs/reviews/dependencies-2026-10-26.md`). Not in what ships; re-triage.
- Incident response: none written (G9).
- Residency: everything is in the United States (3.1). Korean law permits this
  with disclosure (4.1); there is no Korean copy.

### 5.9 Against Korea's safety-measures standard [P for the standard's content]

| Measure | State |
| --- | --- |
| Internal management plan | missing (G9) |
| Access rights, least privilege | in code: yes; for staff: unwritten |
| Access control, session timeout | yes; 30 days unused, 180 at most, is long for an admin |
| Encryption: passwords one-way, transit | yes |
| Access records for those who handle personal data | missing for direct database access |
| Malware protection | not applicable to servers; no scan of uploads |
| Destruction | yes, with tests |

---

## 6. Identity

- **Ownership and recovery.** Password accounts cannot be recovered (G10). An
  account that only ever used a password has no proven address, so support
  cannot tell its owner from a stranger. Google and Apple accounts are proven.
- **Linking and takeover.** Handled well (5.1). An account already linked to
  one Google identity refuses a second (`lib/provider-account.ts`).
- **Minors and age assurance.** None (G4). For a named university cohort joined
  by a private link, a self-declared "18 or older" is proportionate; stronger
  checks would mean collecting identity documents, which is worse.
- **Impersonation in the cohort.** A student types any name at join
  (`routes/cohorts.ts:186-190`); the join code is the only gate. Someone with
  the link could join as another student or as an outsider. Mitigations
  without new data: the organizer checks the roster against the class list
  (the roster exists for this), rotates the link if it leaks, and can remove a
  seat. No route that lets the organizer remove a member was found in
  `routes/cohorts.ts` (only the student's own leave): a gap for the week.
- **Deletion verification.** In the app, the session is the proof (G17 asks
  for a fresh one). By email, there is no way to verify a password-only
  account; the policy should say requests are made in the app.

---

## 7. AI-specific

- **Transparency.** 4.2 and G15. The terms already say AI output can be wrong.
- **Profiling and sensitive traits.** Principles are inferences about values
  and ambitions: profiling in the plain sense. Limits in place: the person
  sees every inference; "is this you? yes / not quite / no" and delete exist
  (`routes/feedback.ts`, `routes/principles.ts`, `routes/signals.ts`); nothing
  inferred is shown to classmates or the organizer (tests in 5.2); prompts
  forbid invention and diagnosis. Missing: the sensitive-category rule (G7).
- **How the controls map to rights.** See the inference: access. "Not quite":
  correction. "No" and delete: erasure and objection. Export: portability.
  Leaving the cohort and taking a save out: withdrawal of consent. The read
  ledger in the export: a record of disclosure. This is a good story to tell;
  the policy does not yet tell it.
- **Training.** No route opts in to training. Whether a provider may train
  depends on G5 and G6. The policy must say it either way since April 2026 **[S]**.
- **Output retention.** Outputs are stored as the person's data and erased with
  them; superseded versions are kept as a chain (`top_of_mind` versions,
  `statement-chains`) and exported.
- **Human review by the team.** The runbook's rule is "students' words are
  never opened to diagnose anything". It is a sentence, not a control (G9).
  Evaluation tooling under `tools/eval` uses invented personas, which is right;
  confirm no real saves are ever copied into it.

---

## 8. Checklists and questions

### 8.1 Privacy policy contents (items only; the lawyer writes the text)

1. Operator's legal name, country and contact. **Missing.**
2. Purposes of processing, per purpose. Partial.
3. Items processed, per purpose, including derived data and embeddings. Partial.
4. Retention period per item, and what remains after deletion (3.3). **Missing as periods.**
5. Destruction procedure and method. **Missing.**
6. Entrusted processors and their tasks (3.2). Named in prose; **no table**.
7. Overseas transfer: legal basis; per recipient the items, country, time and
   method, recipient name and contact, purpose, retention; how to refuse and
   the effect. **Missing.**
8. Provision to third parties (cohort members, organizer), if the lawyer
   classes it so. **Missing.**
9. Sensitive information: whether processed, on what basis. **Missing.**
10. Whether saves train AI models, and how to refuse. **Missing.**
11. Automated processing and matching: what it does, how to ask about it. **Missing.**
12. Rights and how to use them, including by a representative. Partial.
13. Privacy officer's name or department and contact. **Missing.**
14. Safety measures in outline. **Missing.**
15. Cookies and similar storage; how to refuse. Present.
16. Children: not for under-14s; the age rule. Says 18; **conflicts with Korean adulthood**.
17. Where to complain: the regulator and dispute mediation bodies **[P]**. Generic.
18. Effective date and change history. Present (`LegalDocument.tsx:28`).
19. Domestic representative, if ever designated. Not applicable now.

### 8.2 Consent and notice contents (items only)

**At sign-up:** the Korean terms and policy, shown; a recorded agreement with
version and time; separately, if the lawyer requires: sensitive information;
overseas transfer; AI processing by named providers; age attestation.

**Cohort notice** (today's five paragraphs cover the first four in part):
what is kept; who sees what; how to leave and erase; that the yes is recorded;
**plus, undecided:** times of putting in and taking out; the first showing of
"who else"; that reads are recorded and can be asked for; exactly what the
organizer sees (names, consent time, pod yes, city, placed words in pod
proposals); that placed saves are read by AI to suggest classmates and pods,
and where that happens; talk recordings and their transcripts; the switch
named by its own words; how long cohort data is kept after the programme;
whom to contact.

### 8.3 Questions for the Korean privacy lawyer

1. Given the operator in plan step 1: domestic or foreign controller, and does
   anything change (representative, jurisdiction clause, regulator contact)?
2. Legal basis for the core service: contract necessity or consent? Which
   consents must be separate at sign-up?
3. Do free-text saves and inferred principles count as processing sensitive
   information, so that a separate consent is needed? Does a "never state
   sensitive inferences" rule change the answer?
4. Most students are 18, minors under the Civil Act. Is parental consent
   needed for the terms or for any consent? Is "18 or older" a sound rule, or
   must it be 19? What about a 17-year-old early entrant?
5. Overseas transfer: is disclosure in the policy enough for AWS, Neon, OpenAI,
   Anthropic, OpenRouter, Google, Cloudflare and PostHog as entrusted
   processing, or does any need separate consent? Does a provider's 30-day
   abuse-monitoring retention make it more than a processor?
6. Is showing placed saves and names to classmates, and names, pod answers and
   city to the organizer, third-party provision needing its own consent? Does
   it change if a university employee is the organizer?
7. Does the university need to approve, and does any reporting of outcomes to
   the programme count as research needing ethics review?
8. Are "who else", meeting suggestions and pod proposals automated decisions
   or profiling that need notice or an objection route?
9. AI Basic Act: is WAKA an AI business with the notice and labelling duties?
   Could pod formation in a university programme be "high-impact"?
10. Talk recordings: what consent is needed from speakers, in what form?
11. Is the read ledger's design (a student sees that "a member" read them, not
    which classmate) acceptable against the access right?
12. What must the breach notice say, to whom, and is the founder's planned
    channel (email to roster addresses) sufficient?
13. Which lighter safety-measure duties apply to an operator this small, and
    what is the minimum internal management plan?
14. Do the terms need Korean consumer-law changes (governing law, liability
    limits, the standard-terms act)?
15. Talks between people (`WAKA_PEOPLE`, off today): when one leaves, blocks or
    erases their account, the talk's words leave both screens at once and are held
    7 days, readable by nobody, so that a report can still copy them. A message somebody takes back leaves both
    screens at once and is held the same 7 days. Is that
    period sound, and what must people be told about it?
16. A report copies what the two said for the two people who read reports. The
    copied words go when dealt with and after 90 days at the longest. The record of
    the report (who reported whom, and which act was taken) stays up to one year after it was dealt with. What an erased person
    had said stays in an open report until then, without saying who it was. Does the
    right to erasure allow that, and are 90 days for the
    words and one year for the record defensible?
17. What does the policy need to say about who reads reports, and about WAKA
    itself reading a talk between people in order to help?

---

## 9. What to tell students, in plain Korean (facts, not wording)

- What you save (words, links, photos, voice) is kept on servers in the United
  States (Amazon and a database company called Neon).
- To read your saves back to you, WAKA sends them to AI companies in the United
  States: OpenAI; Google, through a relay called OpenRouter, for voice notes,
  some photos and search; sometimes Anthropic.
- Whether those companies may keep or learn from what you save: **state this
  only after plan steps 3 to 5 are done.** Today the honest sentence is "they
  may keep it up to 30 days for safety checks".
- WAKA writes sentences about what your saves suggest you care about. An AI
  writes them. They can be wrong. You can say "not quite" or "no", and delete
  any of them.
- Nobody else sees a save unless you put that save in the cohort yourself.
  Then classmates see it with your name.
- The organizer sees who joined and when they agreed, and (today) who said yes
  to a group, the city you typed, and the placed words a proposed group rests on.
- Each time someone else's screen shows your name or your placed save, WAKA
  writes down who, where and which day. You can get that record in your export.
- WAKA also keeps when you put a save in the cohort and when you took it out.
- Talks may be recorded and turned into text, only if the speaker agreed.
- Photos keep their hidden details (such as where they were taken) for now.
- You can leave the cohort at any time; your placed saves leave with you.
- You can delete a save (gone for good after 30 days) or your whole account
  (gone at once; some technical copies fade within about 30 days).
- You can download everything you saved.
- If you forget your password, WAKA cannot yet send a reset email. (Until G10.)
- You must be 18 or older. (Or the rule the lawyer sets.)
- Who to write to with a question, by name.

---

## 10. Sources, and what could not be verified

All accessed 2026-12-27 through web search; the pages themselves were not
opened unless stated. Law firm pages are secondary sources.

### Could not be reached or verified

- **`law.go.kr`, `elaw.klri.re.kr`, `prighter.com`: blocked in this sandbox.**
  No statute, decree or notice was read in its own words. After three failures
  no further fetches were attempted, as instructed.
- Not verified today, stated from prior knowledge **[P]**: PIPA Arts. 15, 21,
  22, 22-2, 23, 26, 29, 35 to 37 as described; the exact list of items in Art.
  28-8(2); the small-operator rules for the privacy officer and safety
  measures; the content of notice 2023-6; repeal of the dormant-account rule;
  CalOPPA; COPPA's scope; GDPR Art. 3(2); S3 and Neon encryption at rest;
  Apple's privacy-manifest rule; Google's 100-user cap for apps in "Testing";
  whether this university takes part in US federal student aid.
- Not found in any source: whether calling a model by API makes WAKA an "AI
  business" under the AI Basic Act; OpenRouter's terms on end-user age; the
  length of Google's paid-tier log retention; whether the 2025 decree changed
  the domestic-representative thresholds; the 2027 CCPA figures.
- Not checkable from code: which legal entity operates WAKA; whether the two
  OpenRouter privacy variables are set in the deployed stages; provider
  account settings and signed data processing terms; the Google consent
  screen's publishing status; the Neon region beyond what the docs record.

### Korea

- PIPC, press release on Kakao Pay and Apple (Jan 2025): https://www.pipc.go.kr/eng/user/ltn/new/noticeDetail.do?nttId=2771
- PIPC, breach reporting page: https://pipc.go.kr/eng/user/lgp/ntp/reportingDivulgence.do
- PIPC, guidance on domestic agents (Apr 2024): https://pipc.go.kr/eng/user/ltn/new/noticeDetail.do?nttId=2488
- PIPC, overseas transfer pages (Korean): https://pipc.go.kr/np/default/page.do?mCode=D060040000
- Chambers, Data Protection & Privacy 2026, South Korea: https://chambers.com/practice-guides/guides/data-protection-privacy-2026/south-korea/trends-and-developments
- Chambers, Cybersecurity 2026 (Korea chapter): https://gpg-pdf.chambers.com/cybersecurity-2026/318/
- BKL legal updates: https://www.bkl.co.kr/en/law/insight/newsletter/6256 and https://www.bkl.co.kr/en/law/insight/newsletter/5374
- law.asia, Doing business in Korea: data privacy compliance: https://law.asia/doing-business-in-korea-data-privacy-compliance
- law.asia, PIPA amendments 2026: https://law.asia/south-korea-pipa-amendments-2026/
- Shin & Kim, 2026 PIPA amendments: https://shinkim.com/eng/media/newsletter/3281
- Hunton, fines up to 10% of revenue: https://www.hunton.com/privacy-and-cybersecurity-law-blog/south-korea-amends-privacy-law-to-authorize-fines-of-up-to-10-of-total-revenue
- Law Times, amended PIPA in force 9.11: https://www.lawtimes.co.kr/news/articleViewAmp.html?idxno=226414
- DLA Piper, Data Protection in South Korea: https://www.dlapiperdataprotection.com/index.html?c=KR&t=law
- Digital Policy Alert, decree 34309 (domestic representative criteria; automated decisions): https://digitalpolicyalert.org/event/18995-implemented-presidential-decree-no-34309-establishing-criteria-for-businesses-subject-to-domestic-representative-designation-under-pipa and https://digitalpolicyalert.org/event/18989-adopted-presidential-decree-no-34309-establishing-data-subject-rights-regarding-automated-decisions-under-pipa
- Asia Economy, domestic representative requirements (2025): https://www.asiae.co.kr/en/article/2025053008290385821
- Chambers, Concretizing rights of data subjects in the AI era: https://chambers.com/articles/concretizing-rights-of-data-subjects-in-the-ai-era
- Newsis, privacy policy drafting guide revised for generative AI (2026-04-24): https://mobile.newsis.com/view/NISX20260424_0003604909
- Byline Network, same (2026-04-24): https://byline.network/2026/04/24-580/
- Shin & Kim, PIPC generative AI guidelines (Aug 2025): https://shinkim.com/eng/media/newsletter/2942
- Baker McKenzie, same: https://connectontech.bakermckenzie.com/?p=5355
- Safety-measures standard, notice 2023-6 (text mirror, not opened): https://wikidocs.net/264634
- Civil Act, English translation (via search summary): https://www.law.go.kr/LSW/eng/engLsInfoR.do?lsiSeq=284415
- Cooley, Korea's AI Basic Act overview (2026-01-27): https://www.cooley.com/news/insight/2026/2026-01-27-south-koreas-ai-basic-act-overview-and-key-takeaways
- Shin & Kim, AI Basic Act decree: https://www.shinkim.com/eng/media/newsletter/3190
- Korea Times, unclear guidance in the AI Basic Act (2026-01-29): https://www.koreatimes.co.kr/business/tech-science/20260129/unclear-guidance-vague-terms-in-ai-basic-act-leave-businesses-in-limbo
- Law Times, AI Basic Act transparency duty: https://www.lawtimes.co.kr/news/articleViewAmp.html?idxno=217123
- Lawtalk, transparency guideline summary: https://www.lawtalk.co.kr/posts/161692

### Providers and platforms

- OpenAI, data controls: https://developers.openai.com/api/docs/guides/your-data
- OpenAI, under-18 API guidance: https://developers.openai.com/api/docs/guides/safety-checks/under-18-api-guidance
- Google, Gemini API Additional Terms: https://ai.google.dev/terms
- Anthropic, API and data retention: https://platform.claude.com/docs/en/build-with-claude/api-and-data-retention
- Anthropic, organizations serving minors: https://support.claude.com/en/articles/9307344-responsible-use-of-anthropic-s-models-guidelines-for-organizations-serving-minors
- OpenRouter, privacy and logging; ZDR; DeepSeek hosting: https://openrouter.ai/docs/guides/privacy/logging , https://openrouter.ai/docs/guides/privacy/zdr , https://openrouter.ai/blog/insights/run-deepseek-us-eu-servers/
- Apple, updated App Review Guidelines (2025-11): https://developer.apple.com/news/?id=ey6d8onl
- TechCrunch on guideline 5.1.2(i): https://techcrunch.com/2025/11/13/apples-new-app-review-guidelines-clamp-down-on-apps-sharing-personal-data-with-third-party-ai
- Google Play, account deletion: https://support.google.com/googleplay/android-developer/answer/13327111
- Google Play, AI-generated content: https://support.google.com/googleplay/android-developer/answer/14094294
- Google, OAuth app verification: https://support.google.com/cloud/answer/13463073 and https://support.google.com/cloud/answer/13464321
- Google API Services User Data Policy: https://developers.google.com/terms/api-services-user-data-policy
- Kakao developer forum, Google sign-in in the in-app browser: https://devtalk.kakao.com/t/oauth/68124

### United States and Europe

- US Department of Education, which institutions FERPA covers: https://studentprivacy.ed.gov/faq/which-educational-agencies-or-institutions-does-ferpa-apply
- Hunton, 2027 CCPA threshold adjustments (announced 2026-12-08; figures not read): https://www.hunton.com/privacy-and-information-security-law/calprivacy-announces-2027-inflation-adjustments-to-ccpa-monetary-thresholds-fine-and-penalty-amounts
- Stinson, CCPA thresholds: https://www.stinson.com/newsroom-publications-ccpa-raises-revenue-thresholds-and-penalties
- Goodwin, EU AI Act transparency obligations in force (Aug 2026): https://www.goodwinlaw.com/en/insights/publications/2026/08/alerts-technology-dpc-eu-ai-act-transparency-obligations-now-in-force

### In this repository

`sst.config.ts`; `packages/api/src/lib/{auth,session,login-throttle,signup-admission,account-reproof,password-first,provider-account,admin-auth,middleware,account-erasure,deleted-shelf,attachment-sweep,profile-export,read-ledger,cohort-notice,cohorts,signal-enrichment,prompt-fence,openrouter-http,openai-http,image-description,audio-transcription,model-budget,share-door}.ts`;
`packages/api/src/routes/{auth-password,auth-google,auth-me,attachments,cohorts,admin-background-jobs}.ts`;
`packages/web/src/lib/analytics.ts`; `packages/web/src/pages/LegalDocument.tsx` and `legal/*.md`;
`docs/goals/the-week-comes-home.md`; `docs/operations/{model-routing,production-readiness,the-week-runbook}.md`;
`docs/reviews/{dependencies-2026-10-26,production-db-setup-2026-11-11,security-2026-10-11}.md`.
