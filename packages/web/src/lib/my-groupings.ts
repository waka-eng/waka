/**
 * MY TEAM, MY TOUR, MY BUS (goal `the-week-comes-home`, Phase 9).
 *
 * Asked once, one at a time, one press each. "I don't know yet" is an answer:
 * it is remembered on this device and not asked again, and the program's page
 * keeps the way to say it later. Nothing about passing is sent to anyone.
 *
 * One thing is asked beside that: a tour that is on now, when they said nothing
 * of it. What they save meanwhile stands under no tour until they do.
 */
import { useCallback, useEffect, useState } from "react";

import { readGroupings, saveMyGroupings, type ApiCohortMoment, type ApiGrouping, type ApiGroupingKind } from "./api/cohorts";
import { usePressesGo } from "./again-by-itself";
import { readProfileText, writeProfileText, type ProfileStorageScope } from "./profile-storage";
import { unsaidNow } from "./week-moment";

/** The bus last: that is where WAKA gets on with them. */
export const GROUPING_ORDER: readonly ApiGroupingKind[] = ["team", "tour", "bus"];

export interface GroupingQuestion { /** what is remembered when it is passed */ key: string; kind: ApiGroupingKind; now: boolean; options: ApiGrouping[] }

const passedBefore = (scope: ProfileStorageScope, groupId: string): string[] => {
  try { const kept: unknown = JSON.parse(readProfileText(scope, `groupingsAsked:${groupId}`) || "[]"); return Array.isArray(kept) ? kept.filter((one): one is string => typeof one === "string") : []; }
  catch { return []; }
};

export function nextQuestion(groupings: readonly ApiGrouping[], passed: readonly string[], moments: readonly ApiCohortMoment[], now: number): GroupingQuestion | null {
  const on = unsaidNow(moments, now), here = groupings.filter((one) => on.some((moment) => moment.groupingId === one.id));
  const kindNow = GROUPING_ORDER.find((kind) => here.some((one) => one.kind === kind));
  const key = `now:${on.map((moment) => moment.id).sort()[0] ?? ""}`;
  if (kindNow && !passed.includes(key)) return { key, kind: kindNow, now: true, options: here.filter((one) => one.kind === kindNow) };
  for (const kind of GROUPING_ORDER) {
    const options = groupings.filter((one) => one.kind === kind);
    if (options.length && !options.some((one) => one.mine) && !passed.includes(kind)) return { key: kind, kind, now: false, options };
  }
  return null;
}

/** All of mine after a press: one team and one bus, any number of tours, and a second press takes it back. */
export function afterPress(groupings: readonly ApiGrouping[], pressed: ApiGrouping): string[] {
  const rest = groupings.filter((one) => one.mine && one.id !== pressed.id && (pressed.kind === "tour" || one.kind !== pressed.kind)).map((one) => one.id);
  return pressed.mine ? rest : [...rest, pressed.id];
}

export function useMyGroupings({ scope, groupId, moments, told }: {
  scope: ProfileStorageScope | null; /** null asks nothing */ groupId: string | null; moments: readonly ApiCohortMoment[];
  /** the server has their word: the schedule says whose each moment is, and is read again */ told?: () => void;
}) {
  const [groupings, setGroupings] = useState<ApiGrouping[]>([]);
  const [passed, setPassed] = useState<string[]>([]);
  const accountId = scope?.accountId, profileId = scope?.profileId;
  const presses = usePressesGo();
  useEffect(() => {
    setGroupings([]);
    if (!groupId || !accountId || !profileId) return;
    setPassed(passedBefore({ accountId, profileId }, groupId));
    const controller = new AbortController();
    /* no answer, no question: it is asked the next time this page is opened */
    readGroupings(groupId, controller.signal).then((found) => { if (!controller.signal.aborted) setGroupings(found); }, () => undefined);
    return () => controller.abort();
  }, [groupId, accountId, profileId]);

  const press = useCallback((one: ApiGrouping, landed?: () => void) => {
    if (!groupId) return;
    void presses.go("mine", async () => { setGroupings(await saveMyGroupings(groupId, afterPress(groupings, one))); landed?.(); told?.(); });
  }, [groupId, groupings, presses, told]);
  const pass = useCallback((question: GroupingQuestion) => {
    if (!groupId || !accountId || !profileId) return;
    presses.forget("mine");
    const next = [...new Set([...passed, question.key])];
    writeProfileText({ accountId, profileId }, `groupingsAsked:${groupId}`, JSON.stringify(next));
    setPassed(next);
  }, [accountId, groupId, passed, presses, profileId]);

  return { groupings, question: nextQuestion(groupings, passed, moments, Date.now()), press, pass, said: presses.said("mine") };
}
