/**
 * No HTTP handler spends the shared model key.
 *
 * There is one Gemini key behind every account. `lib/model-budget.ts` bounds
 * what one account may spend of it, and that budget is enforced in exactly one
 * place: the drain, as it decides whose job to claim next. Every model call
 * the budget governs is therefore a call made from a background job — and a
 * call made anywhere else is a call the budget cannot see.
 *
 * That is not a hypothetical. The cap shipped with `PATCH /api/signals/:id`
 * still embedding a rewritten statement inline, one Gemini call per request,
 * on a route any account holder can drive as fast as their connection allows.
 * The queue was capped and the door beside it was open. Reviewing for it once
 * found it; only a test keeps finding it.
 *
 * So this reads the route sources as text and asserts the boundary directly.
 * Text rather than types because the property is "this module cannot reach
 * that function", and the cheapest honest way to check reachability across a
 * package is to check that the name never appears. A route needing model work
 * enqueues a job; the job is where the meter is.
 */

import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const ROUTES_DIR = dirname(fileURLToPath(import.meta.url));
const API_ROOT = resolve(ROUTES_DIR, "..", "..");

/**
 * Every entry point whose body ends in a request to Gemini, and the module
 * that declares it.
 *
 * Named one by one rather than inferred, because "does this eventually call
 * the model" is not something a regex can decide — `signal-derivation.ts`
 * exports both `deriveSignalsForInspiration`, which spends the key, and
 * `computeSignalConfidence`, which is arithmetic a route is welcome to use.
 * The declaring module is recorded so that the list cannot rot into a
 * tautology: the first test below fails if a name here is not really exported
 * there, which is what a rename would otherwise do to this guard — leave it
 * passing and checking nothing.
 */
/**
 * Route files that DO reach the model from a handler, each with the reason it
 * is tolerated and what would retire the entry. AN ENTRY HERE IS A DEBT, NOT A
 * BLESSING — it is written down so the hole is visible in code rather than
 * absent from it.
 *
 * The gate still fires for every file NOT listed here, which is the property
 * worth keeping: a new handler cannot start spending the shared key quietly.
 */
const ACKNOWLEDGED: Record<string, string> = {
  "principles.ts":
    "Layer 4 landed on `dev` (PRs #254/#257) while the per-account budget " +
    "landed on this branch; neither side could see the other, and the merge " +
    "is where they meet. `POST /api/principles` calls the provider inline to " +
    "route a declaration, so those calls are not metered.\n\n" +
    "Tolerated rather than moved because the fix is not mechanical: enqueueing " +
    "it makes declaring a principle asynchronous, and whether the author sees " +
    "their declaration resolve immediately is a product decision belonging to " +
    "the person who built the feature, not to whoever merged the branches.\n\n" +
    "Bounded meanwhile: one short, human-initiated call per declaration — not " +
    "background generation, and not a loop. Retire this entry by moving the " +
    "call to the drain (a `route_declaration` job) and deleting the line.",
  "recall.ts":
    "Synchronous query embedding only: <=500 characters, one attempt, 5s deadline, " +
    "no retries/fallback/generation. Current compatible candidates are checked " +
    "before spending. Atomic account_recall_limits reservations enforce ten " +
    "attempts/minute and sixty/hour independently of the queue job budget. " +
    "This exception remains named so other routes cannot quietly gain inline spend.",
  "admin-broadcast-extract.ts":
    "Verified-admin-only synchronous talk extraction (`POST /api/admin/cohorts/broadcast/extract`): " +
    "gated behind requireAuth + humanSessionsOnly + WAKA_ADMIN_HUB=1 + WAKA_COHORTS=1 + " +
    "allowlisted verified admin email. One attempt, 40s deadline, no retries, in-memory " +
    "per-admin limiter (1 in-flight, 6 per 10 minutes), and metered by requireAuth's " +
    "account/cohort spend ceiling. Isolated in its own file so admin-cohorts.ts remains guarded.",
  "audio-transcribe.ts":
    "Synchronous live voice dictation (`POST /api/audio/transcribe`): gated behind requireAuth + " +
    "humanSessionsOnly (no guests, agent keys, or keeper keys), 4 MiB raw audio body ceiling, " +
    "1 in-flight per account, and metered by atomic Postgres `account_transcription_limits` " +
    "reservations (`reserveTranscription`: 1 hour of audio per account per 24 hours). Dispatches " +
    "only through pinned `transcribeAudio` (Google AI Studio `google/gemini-3.5-transcribe`, " +
    "`data_collection: deny`), one bounded attempt, never writes audio or transcripts to storage.",
};

const SPENDS_THE_SHARED_KEY: Record<string, string> = {
  // Native client and the central constructors: a new route cannot evade
  // the same spend boundary by obtaining a client through the factory.
  OpenRouterEmbedding2Candidate: "src/lib/openrouter-media.ts",
  createEmbeddingClient: "src/lib/embedding-provider.ts",
  configuredEmbeddingClient: "src/lib/embedding-provider.ts",
  ensureInspirationEmbedding: "src/lib/inspiration-embeddings.ts",
  indexEmbeddingSource: "src/lib/embedding-indexer.ts",
  embedDiscoveryCandidates: "src/lib/embedding-discovery.ts",
  runEmbeddingShadowBatch: "src/lib/embedding-index-operator.ts",
  reembedSignalStatement: "src/lib/signal-embeddings.ts",
  reembedSignal: "src/lib/signal-embeddings.ts",
  // Extraction, judging, synthesis — the generation calls.
  deriveSignalsForInspiration: "src/lib/signal-derivation.ts",
  // The week's reading (goal `the-week-comes-home`): written by the drain only.
  writeWeekReading: "src/lib/week-reading.ts",
  writePodSteps: "src/lib/pod-steps.ts",
  extractBroadcastCards: "src/lib/broadcast-extraction.ts",
  // Newly exported when signal-derivation.ts was split. It was module-private
  // before, so nothing could reach it and it never needed listing; the split
  // called that "a visibility change, not a behaviour change", and visibility
  // is precisely what this guard polices. It holds the tie-breaker model call
  // in the band between the two thresholds.
  applyCandidates: "src/lib/signal-match-or-mint.ts",
  refreshTopOfMindForProfile: "src/lib/top-of-mind-synthesis.ts",
  extractSignalCandidates: "src/queue/gemini.ts",
  judgeSignalMatch: "src/queue/gemini.ts",
  synthesizeTopOfMind: "src/queue/gemini.ts",
  reviewTopOfMind: "src/queue/gemini.ts",
  // Enrichment: describing an image or transcribing audio is a model call,
  // and the attachment path reaches it.
  describeImage: "src/lib/image-description.ts",
  transcribeAudio: "src/lib/audio-transcription.ts",
  hearSpeech: "src/lib/audio-transcription.ts",
  enrichAttachment: "src/lib/signal-enrichment.ts",
  enrichImageAttachment: "src/lib/signal-enrichment.ts",
  // The provider factory and the raw transport, so a route cannot simply
  // assemble its own call out of the parts.
  getDefaultModelProvider: "src/lib/model-provider.ts",
  createGeminiModelProvider: "src/lib/gemini-model-provider.ts",
  fetchModelWithTimeout: "src/lib/gemini-http.ts",
};

function routeSources(): Array<{ file: string; source: string }> {
  return readdirSync(ROUTES_DIR)
    .filter((name) => name.endsWith(".ts") && !name.includes(".test."))
    .sort()
    .map((name) => ({
      file: `packages/api/src/routes/${name}`,
      source: readFileSync(join(ROUTES_DIR, name), "utf8"),
    }));
}

describe("model spend stays on the queue", () => {
  it("names only functions that really are exported where they are said to be", () => {
    const wrong = Object.entries(SPENDS_THE_SHARED_KEY).filter(([name, path]) => {
      const source = readFileSync(resolve(API_ROOT, path), "utf8");
      return !new RegExp(`export (async function|function|class|const) ${name}\\b`).test(source);
    });
    expect(
      wrong.map(([name, path]) => `${name} is not exported by ${path}`),
      "A renamed export would leave this guard passing while checking nothing. " +
        "Update the list in the same diff as the rename.",
    ).toEqual([]);
  });

  it("keeps every one of them out of every route handler", () => {
    const found: string[] = [];
    for (const { file, source } of routeSources()) {
      if (Object.keys(ACKNOWLEDGED).some((f) => file.endsWith(`/${f}`))) continue;
      for (const name of Object.keys(SPENDS_THE_SHARED_KEY)) {
        if (!new RegExp(`\\b${name}\\b`).test(source)) continue;
        found.push(`${file} reaches ${name}`);
      }
    }
    expect(
      found,
      "A request handler must not call the model directly: the per-account " +
        "budget is enforced at the drain, so a call made inside a Hono " +
        "handler is a call nothing counts. Enqueue a job instead.",
    ).toEqual([]);
  });
});
