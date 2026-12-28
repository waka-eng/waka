/**
 * THE EVIDENCE UNDER A PROFILE'S SIGNALS, AS THE OWNER MAY READ IT.
 *
 * Moved here from `routes/signals.ts` (which re-exports it) so that
 * `lib/ground-saves.ts` reads it without importing a route: that import
 * closed a cycle through the signals route once already and left the route
 * unmounted (`test/import-cycles.test.ts`).
 */
import { together } from './together.js';
import { and, asc, desc, eq, inArray, isNotNull } from "drizzle-orm";

import { attachments, inspirations, reflections, signalEvidence, signals } from "../db/index.js";
import { effectiveAttachmentStatus, effectiveAttachmentText } from "./attachment-material.js";
import type { getDb } from "./db.js";
import { quoteForEvidence } from "./salience.js";
import { linkTitle, quotedText } from "./quoted-save.js";
import { evidenceSupportCurrent } from "./signal-support-state.js";

type WakaDb = ReturnType<typeof getDb>;

const MAX_EVIDENCE_PREVIEW_LENGTH = 220;

export interface SignalEvidenceItem {
  /** Explicitly false for withdrawn/superseded source support. */
  current: boolean;
  inspirationId: string;
  /** A bounded excerpt of the capture — enough to recognize, not the whole. */
  preview: string;
  reason: string | null;
  quote: string | null;
  /** Whose words the quote is ("own" | "enrichment"). Null when there is no
      quote, or when the quote predates span verification — a consumer must
      treat a null-source quote as unverified. */
  quoteSource: "own" | "enrichment" | null;
  /** Present only when the quoted words come from this saved reflection. */
  quoteReflectionId?: string | null;
  createdAt: string;
}

/** A bounded excerpt: enough to recognize the save, not the whole of it. */
export function truncateEvidencePreview(value: string): string {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (normalized.length <= MAX_EVIDENCE_PREVIEW_LENGTH) return normalized;
  return `${normalized.slice(0, MAX_EVIDENCE_PREVIEW_LENGTH - 3).trimEnd()}...`;
}

/**
 * THE EVIDENCE UNDER A PROFILE'S SIGNALS, AS THE OWNER MAY READ IT. One read
 * path for every surface that shows the saves behind a statement: a signal's
 * own page (`getProfileSignal`) and the saves a top-of-mind entry rests on
 * (`lib/ground-saves.ts`, 2026-12-26). Scoped twice: the signal is this
 * profile's, and the evidence row is owned by this profile, so another
 * profile's save can never ride along. Newest save first per signal.
 */
export async function loadProfileSignalEvidence(
  db: Pick<WakaDb, "select">,
  input: { profileId: string; signalIds: string[] },
): Promise<Map<string, SignalEvidenceItem[]>> {
  const bySignal = new Map<string, SignalEvidenceItem[]>();
  if (input.signalIds.length === 0) return bySignal;
  const evidenceRows = await db
    .select({
      signalId: signalEvidence.signalId,
      inspirationId: signalEvidence.inspirationId,
      reason: signalEvidence.reason,
      quote: signalEvidence.quote,
      quoteSource: signalEvidence.quoteSource,
      quoteReflectionId: signalEvidence.quoteReflectionId,
      material: signalEvidence.material,
      current: evidenceSupportCurrent(),
      /* dated by the CAPTURE that witnesses it (dev, PR #266): evidence is
         as old as the memory, not as the pass that noticed it */
      createdAt: inspirations.createdAt,
      text: inspirations.text,
      title: linkTitle(),
    })
    .from(signalEvidence)
    .innerJoin(signals, eq(signals.id, signalEvidence.signalId))
    .innerJoin(inspirations, eq(inspirations.id, signalEvidence.inspirationId))
    .where(and(inArray(signalEvidence.signalId, input.signalIds), eq(signals.profileId, input.profileId), eq(signalEvidence.ownerProfileId, input.profileId)))
    .orderBy(desc(inspirations.createdAt), asc(inspirations.id));

  const reflectionIds = evidenceRows.flatMap((row) => row.quoteReflectionId ? [row.quoteReflectionId] : []);
  const enrichedIds = evidenceRows.filter((row) => row.quoteSource === "enrichment").map((row) => row.inspirationId);
  const [quotedAnswers, enriched] = await together(() => reflectionIds.length ? db.select({ id: reflections.id, answer: reflections.answer })
    .from(reflections).where(and(eq(reflections.profileId, input.profileId), inArray(reflections.id, reflectionIds),
      eq(reflections.skipped, false), isNotNull(reflections.answer))) : [],
    () => enrichedIds.length ? db.select({ inspirationId: attachments.inspirationId, text: effectiveAttachmentText })
    .from(attachments).where(and(eq(attachments.profileId, input.profileId), inArray(attachments.inspirationId, enrichedIds),
      eq(effectiveAttachmentStatus, "ready"), isNotNull(effectiveAttachmentText))) : []);
  const answersById = new Map(quotedAnswers.map((row) => [row.id, row.answer ?? ""]));
  // Request-local only: preserve attachment order/first matching quote while
  // avoiding a full attachment-array scan for every evidence row.
  const enrichedByInspiration = new Map<string, string[]>();
  for (const { inspirationId, text } of enriched) {
    if (inspirationId === null) continue;
    const texts = enrichedByInspiration.get(inspirationId) ?? [];
    texts.push(text ?? "");
    enrichedByInspiration.set(inspirationId, texts);
  }
  for (const evidence of evidenceRows) {
      const sources = evidence.quoteSource === "enrichment"
        ? enrichedByInspiration.get(evidence.inspirationId) ?? []
        : evidence.quoteReflectionId ? [answersById.get(evidence.quoteReflectionId) ?? ""] : [evidence.text];
      const quote = evidence.current === true ? sources.map((text) => quoteForEvidence(evidence.quote, { text, enrichment: null }, 500)).find(Boolean) ?? null : null;
      const item: SignalEvidenceItem = {
        inspirationId: evidence.inspirationId,
        current: evidence.current === true,
        preview: truncateEvidencePreview(quotedText(evidence.text, evidence.title)),
        reason: evidence.current === true && evidence.material ? evidence.reason : null,
        quote,
        quoteSource: quote ? evidence.quoteSource : null,
        quoteReflectionId: quote ? evidence.quoteReflectionId : null,
        createdAt: evidence.createdAt.toISOString(),
      };
      const bucket = bySignal.get(evidence.signalId);
      if (bucket) bucket.push(item); else bySignal.set(evidence.signalId, [item]);
  }
  return bySignal;
}

