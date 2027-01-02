/**
 * EVERY LINE OF THE PROGRAMS A PERSON IS IN (`GET /api/lists/lines`), and what
 * a press on one did, at once: a line added says so before the server has
 * answered, and says it no longer if the server refuses.
 *
 * Read again when a save or a pass says the lists changed, when a save that
 * waited has landed, and when the page is come back to. Never on a timer.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { fetchProgramLines, type ApiProgramLine } from "./api/lists";
import { fetchInspiration } from "./api/inspirations";
import { formatListItemSaveText } from "./broadcast-lists";
import { useAgainByItself } from "./again-by-itself";
import type { ProfileStorageScope } from "./profile-storage";
import { saveListItem } from "./save-list-item";
import { onBroadcastFeedChanged } from "./use-together-door";
import { listItemsWaiting, watchOutbox } from "./week-outbox";

/** The save it became; `sending`: pressed a moment ago; `waiting`: on this device until there is a connection. */
export type LineAdded = { id: string } | "sending" | "waiting" | "removing" | null;

export function useProgramLines(scope: ProfileStorageScope | null, enabled: boolean, onAdded: (line: ApiProgramLine) => void, removeCopy: (id: string, revision: string) => Promise<void>) {
  const accountId = scope?.accountId, profileId = scope?.profileId;
  const own = useMemo(() => (accountId && profileId ? { accountId, profileId } : null), [accountId, profileId]);
  const [lines, setLines] = useState<ApiProgramLine[]>([]);
  const [phase, setPhase] = useState<"loading" | "ready" | "failed">("loading");
  const [pressed, setPressed] = useState<ReadonlyMap<string, LineAdded>>(() => new Map());
  const [waiting, setWaiting] = useState<ReadonlySet<string>>(() => (own ? listItemsWaiting(own) : new Set()));
  const [refused, setRefused] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<{ lineId: string; id: string; revision: string } | null>(null);
  const [removeRefused, setRemoveRefused] = useState<string | null>(null);
  const owner = useRef(own); owner.current = own;
  const locks = useRef(new Set<string>());
  const readVersion = useRef(0);
  useEffect(() => { owner.current = own; return () => { owner.current = null; readVersion.current++; }; }, [own]);
  const [round, setRound] = useState(0);
  const again = useCallback(() => setRound((n) => n + 1), []);

  useEffect(() => {
    if (!own || !enabled) { setLines([]); setPhase("loading"); return undefined; }
    if (locks.current.size) return undefined;
    const version = ++readVersion.current;
    const controller = new AbortController();
    setWaiting(listItemsWaiting(own));
    void fetchProgramLines(controller.signal).then((read) => {
      if (controller.signal.aborted || version !== readVersion.current || owner.current !== own) return;
      setLines(read); setPhase("ready");
      /* The server has said it: what the press said is no longer needed. */
      setPressed((was) => new Map([...was].filter(([, to]) => to === "sending")));
    }).catch(() => { if (!controller.signal.aborted && version === readVersion.current && owner.current === own) setPhase((was) => (was === "ready" ? was : "failed")); });
    return () => controller.abort();
  }, [own, enabled, round]);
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
    pressed.get(line.id) ?? (line.inspirationId ? { id: line.inspirationId } : waiting.has(line.id) ? "waiting" : null), [pressed, waiting]);

  const add = useCallback(async (line: ApiProgramLine) => {
    if (!own || locks.current.has(line.id) || added(line)) return;
    locks.current.add(line.id); readVersion.current++;
    setRefused(null); setRemoveRefused(null);
    setPressed((was) => new Map(was).set(line.id, "sending"));
    try {
      const outcome = await saveListItem({ scope: own, item: line });
      if (owner.current !== own) return;
      if (outcome.kind === "landed") {
        setLines(was => was.map(row => row.id === line.id ? { ...row, inspirationId: outcome.inspiration.id, saveTimes: outcome.times ?? line.saveTimes + 1 } : row));
        setPressed((was) => { const next = new Map(was); next.delete(line.id); return next; });
      }
      else {
        /* It waits on this device now, and the outbox answers for it. */
        setWaiting(listItemsWaiting(own));
        setPressed((was) => { const next = new Map(was); next.delete(line.id); return next; });
      }
      onAdded(line);
    } catch {
      if (owner.current !== own) return;
      setPressed((was) => { const next = new Map(was); next.delete(line.id); return next; });
      setRefused(line.id);
      /* It may have been taken down, or changed: what stands there now is read. */
      again();
    } finally { locks.current.delete(line.id); }
  }, [own, onAdded, again, added]);

  const remove = useCallback(async (line: ApiProgramLine, approved = false) => {
    const saved = added(line);
    if (!own || !saved || typeof saved !== "object" || locks.current.has(line.id) || locks.current.has(saved.id)) return;
    locks.current.add(line.id); locks.current.add(saved.id); readVersion.current++;
    setRemoveRefused(null); setRefused(null);
    setPressed(was => new Map(was).set(line.id, "removing"));
    try {
      // Read the owner's current association, not a stale row from another visit.
      const fresh = await fetchProgramLines();
      if (owner.current !== own) return;
      const associated = fresh.find(row => row.id === line.id && row.inspirationId === saved.id);
      if (!associated) throw new Error("association changed");
      const copy = await fetchInspiration(saved.id, { profile: own.profileId });
      if (owner.current !== own) return;
      const revision = copy.materialRevision;
      if (copy.id !== saved.id || copy.profileId !== own.profileId || !revision || !/^[1-9]\d{0,18}$/.test(revision)) throw new Error("copy changed");
      const expectedLink = associated.kind === "link" ? associated.url?.trim() : null;
      const unchangedAttachments = expectedLink ? copy.attachments.length === 1 && copy.attachments[0]?.type === "link" && copy.attachments[0]?.url === expectedLink : copy.attachments.length === 0;
      const edited = revision !== "1" || copy.text !== formatListItemSaveText(associated) || copy.visibility !== "private"
        || !!copy.reflections.length || !unchangedAttachments;
      if (edited && !(approved && confirmation?.lineId === line.id && confirmation.id === saved.id && confirmation.revision === revision)) {
        setConfirmation({ lineId: line.id, id: saved.id, revision });
        return;
      }
      setConfirmation(null);
      await removeCopy(saved.id, revision);
      if (owner.current !== own) return;
      // All aliases of this personal copy revert, but the broadcast stays.
      setLines(was => was.map(row => row.inspirationId === saved.id ? { ...row, inspirationId: null, saveTimes: Math.max(row.saveTimes, fresh.find(one => one.id === row.id)?.saveTimes ?? 0) } : row));
      setPressed(was => new Map([...was].filter(([, next]) => typeof next !== "object" || next === null || next.id !== saved.id)));
    } catch {
      if (owner.current !== own) return;
      setConfirmation(null); setRemoveRefused(line.id);
    } finally {
      locks.current.delete(line.id); locks.current.delete(saved.id);
      if (owner.current === own) {
        setPressed(was => { const next = new Map(was); next.delete(line.id); return next; });
        again();
      }
    }
  }, [own, added, confirmation, removeCopy, again]);

  return { lines, phase, added, add, refused, removeRefused, remove, confirmation: confirmation?.lineId ?? null, cancelRemove: () => setConfirmation(null), again };
}
