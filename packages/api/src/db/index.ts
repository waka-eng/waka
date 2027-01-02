/**
 * Drizzle schema barrel.
 *
 * Re-exports every table, enum, type, and relations object so callers (Hono
 * handlers, the background worker, drizzle-kit, vitest) have one import path:
 *
 *   import { accounts, profiles, inspirations, signals } from "./db";
 *
 * **One name per concept, and no aliases.** Never re-export a table under a
 * second identifier, however convenient it looks during a rename: a table
 * with two names is a bug waiting for someone to write code against the
 * wrong one, and the reader who finds both has no way to tell which is
 * authoritative.
 *
 * The three layers, in order:
 *   inspirations (raw capture) → signals (evidence-backed patterns)
 *   → top_of_minds + top_of_mind_entries (one artifact per profile/group)
 */

export * from "./schema-accounts";
export * from "./schema-profiles";
export * from "./schema-principles";
export * from "./schema-login-failures";
export * from "./schema-sessions";
export * from "./schema-consultations";
export * from "./schema-mcp-reads";
export * from "./schema-statement-chains";
export * from "./schema-agent-keys";
export * from "./schema-keeper-keys";
export * from "./schema-harvest";
export * from "./schema-deleted";
export * from "./schema-experiences";
export * from "./schema-grants";
export * from "./schema-cli-login-codes";
export * from './schema-mobile-login-codes';
export * from './schema-apple-sign-in';
export * from "./schema-inspirations";
export * from "./schema-inspiration-processing";
export * from "./schema-inspiration-save-requests";
export * from "./schema-attachments";
export * from './schema-attachment-objects';
export * from "./schema-reflections";
export * from "./schema-reviews";
export * from "./schema-conversations";
export * from "./schema-conversation-origins";
export * from "./schema-embeddings";
export * from "./schema-signals";
export * from "./schema-review-evidence";
export * from "./schema-review-processing";
export * from "./schema-signal-support-reviews";
export * from "./schema-generation-revisions";
export * from "./schema-principle-work";
export * from "./schema-top-of-mind";
export * from "./schema-groups";
export * from "./schema-group-coedit";
export * from "./schema-background-jobs";
export * from "./schema-feedback";

export * from "./schema-background-job-runs";

export * from './schema-account-chat-limits.js';
export * from './schema-account-transcription-limits.js';
export * from './schema-account-recall-limits.js';

export * from './schema-embedding-indexes.js';

export * from './schema-signup-admissions.js';

export * from './schema-account-attachment-upload-limits.js';
export * from './schema-hunches.js';
export * from './schema-save-reactions.js';
export * from './schema-save-drawings.js';
export * from './schema-asked-before.js';
export * from './schema-chat-openings.js';
export * from './schema-introductions.js';
export * from './schema-people.js';
export * from './schema-cohorts';
export * from './schema-cohort-spend';
export * from './schema-cohort-sharing';
export * from './schema-read-ledger';
export * from './schema-notes';
export * from './schema-pods';
export * from './schema-tonight-lines';
export * from './schema-talk-recordings';
export * from './schema-first-visit.js';
export * from './schema-meetings';
export * from './schema-week-readings';
export * from './schema-home-lines';
export * from './schema-line-reactions';
export * from './schema-broadcasts';
export * from './schema-brought-back';
export * from './schema-admin-analytics';
export * from './schema-push';
export * from './schema-oauth';
export * from './schema-account-spend';
