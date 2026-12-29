/**
 * EVERYTHING OF THEIRS, HOWEVER MUCH IT IS (review, 2026-12-29: the download
 * refused anybody past about 700 inspirations, and there was no other way out).
 *
 * The server gives it in parts, each bounded, and says where the next goes on
 * from. This puts them together: a list goes on where the last part left it.
 * One part at a time, so a slow phone and the server are asked the same little
 * each time. While another page of theirs is reading a part, it waits its turn.
 *
 * ONE PERSON'S, ALL OF IT. The cookie is the whole browser's, and another person
 * can sign in between two parts: the first says whose it is, and each after it is
 * asked for as that person (`?as=`, refused to anybody else).
 */
import { ApiError, apiPath, getJson } from "./api/http";

const TURN_MS = 2_000;
/** Two pages downloading at once each wait for the other; past this something else is wrong. */
const TURNS = 20;

interface Part { export: Record<string, unknown>; next: string | null }

const later = (ms: number, signal: AbortSignal) => new Promise<void>((resolve) => {
  const timer = setTimeout(resolve, ms);
  signal.addEventListener("abort", () => { clearTimeout(timer); resolve(); }, { once: true });
});

export async function readWholeExport(signal: AbortSignal, onPart: () => void = () => {}): Promise<Record<string, unknown>> {
  const whole: Record<string, unknown> = {};
  let next: string | null = "", whose = "";
  for (let waited = 0; next !== null;) {
    let part: Part;
    try {
      part = await getJson<Part>(apiPath(`/export?after=${encodeURIComponent(next)}${whose}`), "Could not prepare export", signal);
    } catch (failure) {
      if (!(failure instanceof ApiError) || failure.code !== "export_busy" || signal.aborted || (waited += 1) > TURNS) throw failure;
      await later(TURN_MS, signal);
      continue;
    }
    /* A part that does not say whether there is more is not the end of anything: half a file is never handed over as the whole. */
    if (!part?.export || typeof part.export !== "object" || (part.next !== null && (typeof part.next !== "string" || !part.next || part.next === next))) throw new Error("Invalid profile export");
    for (const [name, rows] of Object.entries(part.export)) {
      const had = whole[name];
      if (Array.isArray(had) && Array.isArray(rows)) for (const row of rows) had.push(row);
      else whole[name] = rows;
    }
    const owner = (whole.profile as { id?: unknown } | null | undefined)?.id;
    if (typeof owner === "string") whose = `&as=${encodeURIComponent(owner)}`;
    next = part.next; waited = 0;
    onPart();
  }
  return whole;
}
