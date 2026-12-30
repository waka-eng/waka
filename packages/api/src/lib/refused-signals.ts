import { and, desc, eq, inArray } from "drizzle-orm";

import { feedback } from "../db/index.js";
import type { getDb } from "./db.js";
import { feedbackWordingCurrent } from "./feedback-revisions.js";

/** The patterns whose words, as they stand, the person last said no or "not quite" to. */
export async function refusedSignals(db: Pick<ReturnType<typeof getDb>, "select">, profileId: string, ids: string[]): Promise<ReadonlySet<string>> {
  if (!ids.length) return new Set();
  const rows = await db.select({ id: feedback.targetId, value: feedback.value }).from(feedback)
    .where(and(eq(feedback.profileId, profileId), eq(feedback.targetType, "signal"), inArray(feedback.targetId, ids), feedbackWordingCurrent()))
    .orderBy(feedback.targetId, desc(feedback.createdAt), desc(feedback.id));
  /* The newest of each comes first. */
  const last = new Map<string, string>();
  for (const row of rows) if (!last.has(row.id)) last.set(row.id, row.value);
  return new Set([...last].filter(([, value]) => value !== "true").map(([id]) => id));
}
