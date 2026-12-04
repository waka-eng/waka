# Model routing and production preparation

The default hosted OpenAI task profile is [model-profile.json](../../infra/model-profile.json).
SST uses it for explicit `development`, `dev` and `production` stages; other
stages retain their existing selection. A source candidate is not a live rollout.
OpenAI Responses uses Terra-low for text and supported vision, Sol-medium for
Top of Mind drafts, and Sol-low for ranking candidates and mandatory publication
review. Direct Anthropic Messages uses ephemeral system-prompt caching with
Opus 5.5 (`claude-opus-5-5`, adaptive thinking, medium effort) for Top of Mind
drafts, Sonnet 5.5 (`claude-sonnet-5-5`, `between_tools` low effort) for
ranking candidates, mandatory publication review, and Principle distillation, and
Haiku 5.5 (`claude-haiku-5-5`, adaptive thinking, low effort) for chat,
reflection/review questions, per-save plumbing, and supported vision.
The existing prompt builders and application parsers are shared. No tool use,
streaming, Pro mode, server-side conversation history or automatic paid fallback
is added. Existing completion caps, human locks, ownership, citations, currentness,
opening recovery, idempotency, Stop and quota fences remain authoritative.

The current owner-approved AI allowance is a $10/month COMBINED dev+production
spending target with alerts and existing quotas, not an automatic hard stop.
Native unknown costs stay unknown. Per-key limits and project alerts do not prove
a global invoice cap; no provider reroute or shared budget service is added.

This document describes source configuration. It is not proof that credentials,
account access, a model-quality comparison or a deployment has passed.

## Selection and credentials

`WAKA_GENERATION_PROVIDER` accepts `openai`, `anthropic`, `openrouter` or `gemini`. An explicit
selection requires that provider's key; it never falls back after a missing key,
HTTP failure or unknown dispatch. The optional `gemini` selection uses the
OpenRouter key for Gemini 3.1 Flash Lite. Hosted dev and production default to OpenAI. Each stage can select direct Claude separately. See the [switch and rollback procedure](../claude-switch.md).
For OpenAI, task configuration is read from
the existing `WAKA_MODEL_*` names; native IDs must be `gpt-6.1-terra` or
`gpt-6.1-sol`, without an OR prefix. Sol never receives disabled reasoning or
sampling controls; Terra-low tasks also omit sampling controls.
For Anthropic, task configuration is read from the same `WAKA_MODEL_*` names;
native IDs must be `claude-haiku-5-5`, `claude-sonnet-5-5` or `claude-opus-5-5`,
without an OR prefix.

SST binds the selected generation credential to the API, BackgroundWorker and PrincipleRefresh. OpenAI uses `OpenAiApiKey` and `OPENAI_API_KEY`. Claude uses `AnthropicApiKey` and `ANTHROPIC_API_KEY`. Web, cleanup, monitoring, probe and budget functions receive no
model key. Release preflight must establish credential readiness; provider
entitlement is not established by source or by sharing a key reference.

For the owner-authorized 2026-11-17 release, development and production explicitly
reference the existing `OPENAI_API_KEY_DEVELOPMENT` GitHub secret temporarily.
Production has four step-scoped consumers: validation, read-only preview, stdin
setup and private runtime comparison. There is no automatic fallback to another
secret name and no key copy into source, local env files or artifacts. The
existing setter still receives `SST_STAGE=production` for production and writes
only that stage's SST namespace; DB/auth/Google/other-provider credentials keep
their production bindings. A later dedicated production-key change is separate.
Development exposure remains limited to validation, stdin setup and private
runtime comparison. Production additionally supplies `SST_SECRET_OpenAiApiKey`
to the existing read-only preview step. Install/web-build/job/global environment
receives neither OpenAI value. Validation fails before stage reads, secret writes,
migrations or deployment if the required production credential is absent.
Secret-name metadata alone does not establish a value or provider entitlement.

[`set-generation-secret.mjs`](../../scripts/set-generation-secret.mjs) is the one stdin
mechanism for all three exact stages. It rejects aliases/whitespace/unknown
stages, missing or oversized keys, sends no key in argv, strips both providers’ key env
names from the child, and bounds private child diagnostics. It replaces the
former development-only helper; there is no alias or second setter. Source tests
use synthetic keys and fake children. Running it still requires an authorized
same-stage setup; this change performs no secret write. Preserve DB/auth/provider
credentials and never reuse local S3-only credentials for deployment.

Fresh-human enrollment now has one stage-neutral name,
`WAKA_ENROLL_NEW_EMPTY_HUMAN_EMBEDDING_2`. Enabled enrollment requires exact
`WAKA_STAGE` and trusted `SST_RESOURCE_App` name/stage agreement for one of the
three supported stages. SST sets API dev/development/production to `1` and omits it from workers and
PrincipleRefresh. Only genuinely newly inserted empty human profiles enroll. There is no legacy flag alias,
missing-control flip, existing-profile migration or paid call in the helper.
The old name is ignored/off if only that name is supplied. Deployment of the new
API supplies the new name atomically; the preserved owner local launcher and
loaded backend were not updated or restarted. A future local source update must
review its launcher separately before expecting new-human model2 enrollment.

Existing production profiles still require their separately reviewed, current
coverage and atomic cutover. Enabling the new-human default does not migrate them. The exact
compiled `embedding2.dev-candidates.v1` is an explicitly limited dev policy,
not independent calibration or evidence of broad production quality. See the
[production readiness gates](production-readiness.md).

## OpenAI Responses contract and privacy

Each request is stateless with `store:false`, `stream:false`, a bounded completion
cap and no response-history ID or tools. Only completed, matching-model assistant
JSON is accepted; incomplete/refused/foreign-model/tool output is not published.
Chat retains JSON-object mode and its existing strict app parser. Conditional
multi-source Review questions also use JSON mode because their root `anyOf` is
outside OpenAI's strict root-object schema contract. The neutral format directive
does not alter human/source words. Other supported schemas use strict conversion.

`store:false` disables response application state; it does **not** establish Zero
Data Retention. Default abuse-monitoring retention and account-specific controls
are separate provider facts. OR `data_collection`/`zdr` preferences do not become
OpenAI controls. No account policy change is made, and prompts, results, error
bodies, response IDs and encrypted reasoning are never written by the new logger.

Native usage is numeric **structured logs only**: real `Provider:openai`, closed
task/model/reasoning/outcome fields, tokens and duration. Cost is unknown/unpriced;
native usage is not OR `usage.cost`. JSON decoding and task-parser acceptance are
separate outcomes. No `_aws` declaration is emitted for this provider, creating
**zero new ModelUsage custom metric series**. Existing fixed Faults metrics still
cover transport/parser failures. Additional log ingestion is variable; existing
function log retention is unchanged. Do not add a third EMF Provider series
without recounting the approved monitoring cost envelope.

## Media and embedding routes

- The selected direct provider handles supported PNG, JPEG, and WebP. Claude accepts up to 7,500,000 raw bytes per image. GIF uses
  OpenRouter DeepSeek. HEIC and HEIF use OpenRouter Gemini 3.1 Flash Lite
  with Google AI Studio pinned. The worker decodes a bounded derivative for
  inference and retains the original file. A transport failure does not
  trigger a second paid provider request.
- Audio transcription uses OpenRouter Gemini 2.5 Flash with Google AI Studio
  pinned. It retains validated original audio, preserves the original
  language, and bounds accepted transcript length. Input limits and worker
  retry policies do not establish a dollar cap.
- Active Embedding2 uses OpenRouter with pinned Google AI Studio
  `google/gemini-embedding-2`. It preserves the exact input format and 768
  finite nonzero raw dimensions. It keeps its own namespace. Historical
  Embedding 001 rows remain subject to ordinary retention and erasure.
  Lexical chat remains available when a profile lacks the approved Embedding2
  policy. Saves and review answers that need semantic comparisons keep their
  original queue request and retry budget while they wait. After enrollment,
  the next ordinary worker run can resume them. Activating an existing
  production profile requires independently verified coverage.

## Dev acceptance and rollback

The existing exact-SHA CI guard and serialized, no-auto-unlock dev deployment
remain. The official migration/schema gates are retained; this change adds no
SQL migration. The existing read-only dev audit privately compares all task/profile,
key, stage/SST identity, function ARN, DB target and API-worker pointer bindings
for all three model runtimes. Production release audit now compares the same
canonical task/provider profile, credential, exact account/function/SST identity
and stores for API, BackgroundWorker and PrincipleRefresh, requiring production API
new-human enrollment enabled and absent from all other consumers. It preserves all cleanup no-model-key/queue/IAM gates.
Both audits emit booleans and safe resource names only.
Runtime metadata acceptance does not establish live model quality or entitlement.

Use controlled synthetic requests only after Main reviews a concrete request,
token and cost allowance. Retain unknown/outstanding charges and stop on the first
unexpected transport/config/model or safety failure; no invisible retries or
provider fallbacks. The prior selective cost example omitted formerly-DS short
question/routing volumes; an all-native profile needs those volumes added.

Rollback is a reviewed return to the previous provider/model environment, not
deleting memory or changing vector namespaces. Keep existing provider credentials
until every retained media route and rollback need is deliberately addressed.
Normal delivery is PR to dev with Main review. Main/production promotion requires
a new explicit owner instruction.

Primary contracts: [OpenAI GPT compatibility](https://developers.openai.com/api/docs/guides/latest-model),
[Responses](https://developers.openai.com/api/reference/resources/responses/methods/create),
[structured output](https://developers.openai.com/api/docs/guides/structured-outputs),
[OpenAI data controls](https://developers.openai.com/api/docs/guides/your-data),
[OR STT](https://openrouter.ai/docs/guides/overview/multimodal/stt),
[OR embeddings](https://openrouter.ai/docs/api/api-reference/embeddings/submit-an-embedding-request),
[pinned SST stdin](https://github.com/sst/sst/blob/v3.19.3/cmd/sst/secret.go).
