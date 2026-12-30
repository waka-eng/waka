/**
 * WAKA'S SECRET IS TOLD ONCE (2026-12-30), before a first save and never again:
 * seen, put off, or passed by writing, it is over on this phone. Kept here and
 * nowhere else: no server hears that there was one, or which it was.
 *
 * Off unless the build says `VITE_WAKA_SECRET=1` (`vite.config.ts`).
 */
import { useCallback, useEffect, useState } from "react";

import { readProfileText, writeProfileText, type ProfileStorageScope } from "./profile-storage";

export const SECRET_ON = import.meta.env.VITE_WAKA_SECRET === "1";
const TOLD = "secret-told";

/** `asks`: home is asking for a first save. `writing`: its page to write on is open. */
export function useSecret(scope: ProfileStorageScope | null, { asks, writing, offline }: { asks: boolean; writing: boolean; offline: boolean }): {
  stands: boolean; going: boolean; see: () => void; end: () => void;
} {
  const accountId = scope?.accountId, profileId = scope?.profileId, owner = accountId && profileId ? `${accountId}:${profileId}` : "";
  const [at, setAt] = useState<{ owner: string; step: "going" | "over" } | null>(null);
  const step = at?.owner === owner ? at.step : null, going = step === "going";
  /* Once it is going the network is no matter: a friend is being shown it. */
  const stands = SECRET_ON && asks && owner !== "" && (going || (step === null && !offline && readProfileText(scope, TOLD) === ""));
  const to = useCallback((next: "going" | "over") => {
    if (!accountId || !profileId) return;
    writeProfileText({ accountId, profileId }, TOLD, "1");
    setAt({ owner, step: next });
  }, [accountId, profileId, owner]);
  const see = useCallback(() => to("going"), [to]), end = useCallback(() => to("over"), [to]);
  useEffect(() => { if (stands && writing) end(); }, [stands, writing, end]);
  return { stands, going, see, end };
}
