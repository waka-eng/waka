/**
 * Hono application entry-point.
 *
 * Wires the route modules into a single app that SST deploys to Lambda and
 * that vitest exercises directly via `app.request(...)`. Keep this file thin
 * — handlers belong in `./routes/*` — so route ownership stays obvious.
 *
 * The mounts follow the three layers: inspirations are what a person or an
 * agent captures, signals are what WAKA distills from them, and the top of
 * mind is the single artifact those signals synthesize into.
 *
 * (2026-12-23: `/api/groups` is mounted again for COHORTS ONLY, behind
 * WAKA_COHORTS — `routes/cohorts.ts`. None of what follows came back.)
 *
 * THERE IS NO FOURTH MOUNT. `/api/groups` stood here until 2026-10-15 and
 * carried the whole room surface — the wall, the field, membership, the
 * join code, proposals and the artifact members co-edited. Founder:
 * "방 없애". The web half went first (405ee4aa) after an audit proved rooms
 * had been joinable and nothing else since 2026-10-09: the only list of
 * your rooms was deleted with the only opener of their settings panel, so
 * once you were in one you could never leave it, rename it, remove anyone,
 * close it, or invite anyone. The tables are NOT dropped and the schema
 * files are kept deliberately — delete them and the next `drizzle-kit
 * generate` emits `DROP TABLE`, which is the destructive migration this
 * work has refused throughout. What people wrote in rooms is still in the
 * database; what is gone is every door to it.
 */

import { createCohortPlacementRoutes, createCohortRoutes } from "./routes/cohorts.js";
import { createReportRoutes } from './routes/reports.js';
import { createNoteRoutes } from "./routes/notes.js";
import { createRecallRoutes } from "./routes/recall.js";
import { createSignalDuplicatesRoutes } from "./routes/signal-duplicates.js";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { safeErrorDiagnostic } from "./lib/error-diagnostics.js";
import { handle } from "hono/aws-lambda";
import { mobileCors } from './lib/mobile-cors.js';
import { defaultJsonBodyLimit } from './lib/default-json-body-limit.js';
import { edgeOriginLock } from './lib/edge-origin-lock.js';
import { smallerAnswers } from './lib/smaller-answers.js';
import { recordOperationalFault } from './lib/operational-fault.js';

import { adminBackgroundJobsRoutes } from "./routes/admin-background-jobs.js";
import { createAdminAnalyticsRoutes } from "./routes/admin-analytics.js";
import { createAdminCohortRoutes } from "./routes/admin-cohorts.js";
import { createAdminPushRoutes } from "./routes/admin-push.js";
import { createAdminUsersRoutes } from "./routes/admin-users.js";
import { createListRoutes } from "./routes/lists.js";
import { attachmentsRoutes } from "./routes/attachments.js";
import { createAudioTranscribeRoutes } from "./routes/audio-transcribe.js";
import { createPushDeviceRoutes } from "./routes/push-devices.js";
import { authRoutes } from "./routes/auth.js";
import { feedbackRoutes } from "./routes/feedback.js";
import { healthRoutes } from "./routes/health.js";
import { inspirationsRoutes } from "./routes/inspirations.js";
import { createReviewSessionRoutes } from './routes/review-sessions.js';
import { createInspirationRelevanceRoutes } from './routes/inspiration-relevance.js';
import { createBroughtBackRoutes } from './routes/brought-back.js';
import { createConversationRoutes } from './routes/conversations.js';
import { profilesRoutes } from "./routes/profiles.js";
import { principlesMarkdownRoutes, principlesRoutes } from "./routes/principles.js";
import { createAgentGrantRoutes } from "./routes/agent-grants.js";
import { createConsultationRoutes } from "./routes/consultations.js";
import { agentKeyRoutes } from "./routes/agent-keys.js";
import { keeperKeyRoutes } from "./routes/keeper-keys.js";
import { experienceRoutes } from "./routes/experiences.js";
import { graphRoutes } from "./routes/graph.js";
import { createExportRoute } from "./routes/export.js";
import { createReadingRoute } from "./routes/reading.js";
import { createWeatherMarkdownRoute, createWeatherRoute } from "./routes/weather.js";
import { sessionsRoutes } from "./routes/sessions.js";
import { publicProfileRoutes } from "./routes/public-profiles.js";
import { createShareDoorRoutes } from "./routes/share-door.js";
import { signalsRoutes } from "./routes/signals.js";
import { createClaimsRoutes } from "./routes/claims.js";
import { createHarvestRoutes } from "./routes/harvest.js";
import { createInspirationDaysRoutes } from "./routes/inspiration-days.js";
import { topOfMindRoutes } from "./routes/top-of-mind.js";
import { createMcpReadRoutes } from "./routes/mcp-reads.js";
import { createMcpRoutes } from "./routes/mcp.js";
import { createOAuthDiscoveryRoutes, createOAuthRoutes } from "./routes/oauth.js";
import { recordMcpReads } from "./lib/mcp-reads.js";
import { hunchRoutes } from "./routes/hunches.js";
import { introductionRoutes } from "./routes/introductions.js";
import { peopleRoutes } from "./routes/people.js";
import { createPeopleReportRoutes } from "./routes/admin-people-reports.js";
import { peopleSettingsProblem } from "./lib/people-base.js";
import { reportReadersProblem } from "./lib/people-reports.js";
import { firstVisitDeploymentProblem } from "./lib/first-visit.js";

/* Said once, at startup, when the first visit is switched on somewhere it
   cannot tell visitors apart (it then refuses rather than pooling them). */
{
  const problem = firstVisitDeploymentProblem();
  if (problem) console.warn('[first-visit]', problem);
  /* People and chats stay off until somebody can read reports and be written to. */
  for (const one of [peopleSettingsProblem(), reportReadersProblem()]) if (one) console.warn('[people]', one);
}

export const app = new Hono();
app.onError((error, c) => {
  if (error instanceof HTTPException) return error.getResponse();
  console.error('[api] unhandled request failure', safeErrorDiagnostic(error));
  return c.text('Internal Server Error', 500);
});

/**
 * Nothing this API returns may be cached by anything in front of it.
 *
 * Every response here is scoped to one session's profile, so two callers
 * asking the same URL are owed different answers. A shared cache keyed on the
 * URL alone will happily serve one person's answer to another — measured on
 * the deployed stage before this existed: a non-member's 404 for a group wall
 * was served back to the group's own owner, and the same mechanism would have
 * served a member's wall contents to someone who had never joined.
 *
 * `no-store` rather than `no-cache`, because `no-cache` still permits storing
 * a copy to revalidate later, and there is no revalidation any intermediary
 * could perform here that would establish who is asking. `Vary` is belt and
 * braces for a cache that ignores `Cache-Control` but honours a vary key.
 */
app.use("*", edgeOriginLock);
app.use("*", async (c, next) => {
  await next();
  /* A save that could not be kept is named apart from any other failure: it
     is the one a person loses something to. */
  if (c.res.status >= 500) recordOperationalFault(c.req.method === 'POST' && (c.req.path === '/api/inspirations' || c.req.path === '/api/share-door') ? 'save_failed' : 'api_5xx');
  c.header("Cache-Control", "no-store, private");
  c.header("Vary", "Authorization, Cookie, Origin, Accept-Encoding");
  if (!c.res.headers.has("X-Content-Type-Options")) c.header("X-Content-Type-Options", "nosniff");
  if (!c.res.headers.has("X-Frame-Options")) c.header("X-Frame-Options", "DENY");
  if (!c.res.headers.has("Referrer-Policy")) c.header("Referrer-Policy", "strict-origin-when-cross-origin");
});
app.use('/api/*', smallerAnswers);
app.use('/api/*', mobileCors);
app.use('/api/*', defaultJsonBodyLimit);
/* What each standing key read, on the owner's record (`lib/mcp-reads.ts`). */
app.use('/api/*', recordMcpReads());

// OAuth 2.1 discovery metadata (RFC 9728 / RFC 8414) and Hosted Remote MCP (/mcp).
app.route("/", createOAuthDiscoveryRoutes());
app.route("/api/oauth", createOAuthRoutes());
app.route("/mcp", createMcpRoutes());

// Liveness probe + capability handshake for external clients (waka-mcp
// validates the API URL against it at login; capabilities let clients
// feature-detect instead of guessing).
app.route("/api/health", healthRoutes);

// Signup, login, session, profile preferences, and the CLI loopback flow.
app.route("/api/auth", authRoutes);
app.route("/api/agent-keys", agentKeyRoutes);
app.route("/api/keeper-keys", keeperKeyRoutes);
app.route("/api/experiences", experienceRoutes);
app.route("/api/graph", graphRoutes);

// The memories an account owns — its human profile and any agent profiles.
app.route("/api/profiles", profilesRoutes);
app.route("/api/sessions", sessionsRoutes);
app.route("/api/principles.md", principlesMarkdownRoutes);
app.route("/api/principles", principlesRoutes);
// How WAKA reads you — the loop's rules, one rendering for every kind of
// mind, pinned by lib/the-reading.test.ts so it cannot drift from the code.
app.route("/api/reading.md", createReadingRoute());
// What the loop did — told as days, a view of stored records only, pinned
// by lib/the-weather.db.test.ts so nothing can be said that a row does not
// back. JSON for the world (told + antechamber), markdown for the wire.
app.route("/api/weather.md", createWeatherMarkdownRoute());
app.route("/api/weather", createWeatherRoute());
// Everything visible: the whole human profile as one deterministic bundle,
// the person's own hand only. The anti-Dreaming — you can leave with it.
app.route("/api/export", createExportRoute());
// The hand on the sibling door: explicit, human-granted, revocable
// agent-to-agent read grants. The open default retired with this route.
app.route("/api/agent-grants", createAgentGrantRoutes());
app.route("/api/consultations", createConsultationRoutes());
app.route("/api/mcp-reads", createMcpReadRoutes());

// Deliberately unauthenticated: returns only the owner-approved surface.
app.route("/api/public/profiles", publicProfileRoutes);

// Internal/dev-only queue observability. The router applies its own env
// gate, requireAuth, and admin allowlist, so the namespace stays hidden by
// default while still returning 401 for anonymous callers when enabled.
app.route("/api/admin/background-jobs", adminBackgroundJobsRoutes);
app.route("/api/admin/analytics", createAdminAnalyticsRoutes());
app.route("/api/admin/cohorts", createAdminCohortRoutes());
app.route("/api/admin/push", createAdminPushRoutes());
app.route("/api/admin/users", createAdminUsersRoutes());
// What was reported between people, for the two who read it. Nobody else finds an address here.
app.route("/api/admin/people-reports", createPeopleReportRoutes());
app.route("/api/lists", createListRoutes());

// Cohorts (goal the-week-comes-home): behind WAKA_COHORTS. The per-save door
// is mounted before the archive so its own gates run on its own paths only.
app.route("/api/inspirations", createCohortPlacementRoutes());
app.route("/api/groups", createCohortRoutes());
app.route("/api/notes", createNoteRoutes());
app.route("/api/share-door", createShareDoorRoutes());

// Layer 1 — capture, edit, delete, and search the raw archive.
app.route("/api/inspirations", inspirationsRoutes);
app.route('/api/report', createReportRoutes());
app.route('/api/review-sessions',createReviewSessionRoutes());
app.route('/api/inspiration-relevance',createInspirationRelevanceRoutes());
app.route('/api/brought-back', createBroughtBackRoutes());
app.route('/api/conversations',createConversationRoutes());

// Presigned uploads. The router applies requireAuth at the mount point, so
// no anonymous caller can mint an S3 upload URL.
app.route("/api/attachments", attachmentsRoutes);
// Live voice-to-text via pinned Gemini 3.5 Transcribe (bounded by daily account allowance).
app.route("/api/audio", createAudioTranscribeRoutes());
// Mobile push-notification device registration (independent of WAKA_PEOPLE).
app.route("/api/devices", createPushDeviceRoutes());

// Layer 2 — the evidence-backed patterns WAKA derives, and their shares.
app.route("/api/signals", signalsRoutes);
app.route("/api/recall", createRecallRoutes());
app.route("/api/signal-duplicates", createSignalDuplicatesRoutes());
// The unanswered half of layer 2, at an address of its own — see routes/claims.ts.
app.route("/api/claims", createClaimsRoutes());
// The basket: the person's own sentences, picked from their work, waiting
// to be kept or let go — see routes/harvest.ts and db/schema-harvest.ts.
app.route("/api/harvest", createHarvestRoutes());
// How much was kept on each day — the calendar's one fact.
app.route("/api/inspiration-days", createInspirationDaysRoutes());

// Layer 3 — the one live artifact per profile, and its version chain.
app.route("/api/top-of-mind", topOfMindRoutes);
app.route("/api/hunch", hunchRoutes);
// Introductions between two consenting people: meaning only, never anyone's words.
app.route("/api/introductions", introductionRoutes);
// People who find each other, and their talks (`WAKA_PEOPLE`; off, they are not there).
app.route("/api/people", peopleRoutes);

// Reader verdicts that teach the next regeneration.
app.route("/api/feedback", feedbackRoutes);

export const handler = handle(app);

export default app;
