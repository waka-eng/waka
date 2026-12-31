/**
 * EVERY LINE OF THE PROGRAMS A PERSON IS IN (`GET /api/lists/lines`), and what
 * a press on one did, at once: a line added says so before the server has
 * answered, and says it no longer if the server refuses.
 *
 * Read again when a save or a pass says the lists changed, when a save that
 * waited has landed, and when the page is come back to. Never on a timer.
 *
 * TAKEN DOWN WHILE THEY PRESSED IT (2026-12-31): the check stood for a tenth of
 * a second and the line was gone, though it was in their own. What they pressed
 * on this visit keeps its place, without its words, and says what became of it.
 */
import { useCallback, useEffect, useMemo, useState } from "react";

import { fetchProgramLines, type ApiProgramLine } from "./api/lists";
import { useAgainByItself } from "./again-by-itself";
import type { ProgramLine } from "./program-days";
import type { ProfileStorageScope } from "./profile-storage";
import { saveListItem } from "./save-list-item";
import { onBroadcastFeedChanged } from "./use-together-door";
import { listItemsWaiting, watchOutbox } from "./week-outbox";

/** The save it became; `sending`: pressed a moment ago; `waiting`: on this device until there is a connection. */
export type LineAdded = { id: string } | "sending" | "waiting" | null;

export function useProgramLines(scope: ProfileStorageScope | null, enabled: boolean, onAdded: (line: ApiProgramLine) => void) {
  const accountId = scope?.accountId, profileId = scope?.profileId;
  const own = useMemo(() => (accountId && profileId ? { accountId, profileId } : null), [accountId, profileId]);
  const [lines, setLines] = useState<ProgramLine[]>([]);
  const [emptied, setEmptied] = useState<readonly string[]>([]);
  /** Pressed on this visit; `refused`: and not saved. */
  // eslint-disable-next-line react-hooks/exhaustive-deps -- somebody else's presses are not theirs
  const touched = useMemo(() => new Map<string, { line: ApiProgramLine; refused?: true }>(), [own]);
  const [phase, setPhase] = useState<"loading" | "ready" | "failed">("loading");
  const [pressed, setPressed] = useState<ReadonlyMap<string, LineAdded>>(() => new Map());
  const [waiting, setWaiting] = useState<ReadonlySet<string>>(() => (own ? listItemsWaiting(own) : new Set()));
  const [refused, setRefused] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const again = useCallback(() => setRound((n) => n + 1), []);

  useEffect(() => {
    if (!own || !enabled) { setLines([]); setPhase("loading"); return undefined; }
    const controller = new AbortController();
    setWaiting(listItemsWaiting(own));
    void fetchProgramLines(controller.signal).then((read) => {
      if (controller.signal.aborted) return;
      const stands = new Set(read.lines.map((line) => line.id));
      setLines([...read.lines, ...[...touched.values()].filter(({ line }) => !stands.has(line.id)).map(({ line, refused: not }) => ({ ...line, down: not ? "unsaved" as const : "saved" as const }))]);
      for (const [id, one] of touched) if (one.refused && stands.has(id)) touched.delete(id);
      setEmptied(read.emptied); setPhase("ready");
      /* The server has said it: what the press said is no longer needed. */
      setPressed((was) => new Map([...was].filter(([id, to]) => to === "sending" || !stands.has(id))));
    }).catch(() => { if (!controller.signal.aborted) setPhase((was) => (was === "ready" ? was : "failed")); });
    return () => controller.abort();
  }, [own, enabled, round, touched]);
  useAgainByItself(phase === "failed", again);

  useEffect(() => {
    if (!own || !enabled) return undefined;
    const changed = onBroadcastFeedChanged((whose) => { if (!whose || whose === own.profileId) again(); });
    const shown = () => { if (document.visibilityState === "visible") again(); };
    const stop = watchOutbox((news) => { if (news.scope.accountId === own.accountId && news.scope.profileId === own.profileId) again(); });
    document.addEventListener("visibilitychange", shown);
    return () => { changed(); stop(); document.removeEventListener("visibilitychange", shown); };
  }, [own, enabled, again]);

  const added = useCallback((line: ApiProgramLine): LineAdded =>
    line.inspirationId ? { id: line.inspirationId } : pressed.get(line.id) ?? (waiting.has(line.id) ? "waiting" : null), [pressed, waiting]);

  const add = useCallback(async (line: ApiProgramLine) => {
    if (!own) return;
    setRefused(null);
    touched.set(line.id, { line });
    setPressed((was) => new Map(was).set(line.id, "sending"));
    try {
      const outcome = await saveListItem({ scope: own, item: line });
      if (outcome.kind === "landed") setPressed((was) => new Map(was).set(line.id, { id: outcome.inspiration.id }));
      else {
        /* It waits on this device now, and the outbox answers for it. */
        setWaiting(listItemsWaiting(own));
        setPressed((was) => { const next = new Map(was); next.delete(line.id); return next; });
      }
      onAdded(line);
    } catch {
      setPressed((was) => { const next = new Map(was); next.delete(line.id); return next; });
      setRefused(line.id);
      touched.set(line.id, { line, refused: true });
      /* It may have been taken down, or changed: what stands there now is read. */
      again();
    }
  }, [own, onAdded, again, touched]);

  return { lines, emptied, phase, added, add, refused, again };
}
