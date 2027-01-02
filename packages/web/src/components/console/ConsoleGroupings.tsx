/**
 * `/cohort-console/c/:groupId/groupings`: the program's teams, buses and tours.
 *
 * Three lists, each read first: a name, how many picked it, and what on the
 * schedule is for it. A name opens to rename or remove. Under each list, one
 * field takes a name or a whole column of them. Who picked what is served to
 * nobody, so there is nothing here to show it. Until the program's notice names
 * these, the server takes none: the page says that in one line, without a field.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { mayGoYet, useAgainByItself } from "../../lib/again-by-itself";
import { listCohortMoments, readGroupingDesk, type ApiCohortMoment, type ApiGroupingKind, type ApiGroupingTotal } from "../../lib/api/cohorts";
import { addGroupings, GROUPING_LABEL_MAX, removeGrouping, renameGrouping, type GroupingsChanged } from "../../lib/change-groupings";
import { formatMessage, t, type MessageKey, type SupportedLocale } from "../../lib/i18n";
import { textLang } from "../../lib/text-lang";
import { useConsoleBase } from "./console-base";
import { ConsoleFrame } from "./ConsoleFrame";

const KINDS: ReadonlyArray<{ kind: ApiGroupingKind; title: MessageKey; paste: MessageKey }> = [
  { kind: "team", title: "consoleTeams", paste: "consoleTeamsPaste" },
  { kind: "bus", title: "consoleBuses", paste: "consoleBusesPaste" },
  { kind: "tour", title: "consoleTours", paste: "consoleToursPaste" },
];
const WHY_NOT: Record<Extract<GroupingsChanged, { ok: false }>["reason"], MessageKey> = {
  "one-column": "consoleGroupingOneColumn", "too-long": "consoleGroupingTooLong", "too-many": "consoleGroupingTooMany",
  taken: "consoleGroupingTaken", gone: "consoleGroupingGone", held: "consoleGroupingInTheWay",
};

export function ConsoleGroupings({ cohortId, programName, locale, onBack }: { cohortId: string; programName: string; locale: SupportedLocale; onBack: () => void }): JSX.Element {
  const say = (key: MessageKey) => t(locale, key);
  const { base } = useConsoleBase(cohortId);
  const [groupings, setGroupings] = useState<ApiGroupingTotal[] | null>(null);
  /** the program's notice names these, so they can be added */
  const [mayAdd, setMayAdd] = useState(false);
  const [moments, setMoments] = useState<ApiCohortMoment[]>([]);
  const [unread, setUnread] = useState(false);
  const [typed, setTyped] = useState<Record<ApiGroupingKind, string>>({ team: "", bus: "", tour: "" });
  const [open, setOpen] = useState<{ id: string; label: string; removing: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  /** what did not go, and beside what: a kind's field, or the opened name */
  const [trouble, setTrouble] = useState<{ at: string; key: MessageKey } | null>(null);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const [found, schedule] = await Promise.all([readGroupingDesk(cohortId, signal), listCohortMoments(cohortId, signal)]);
      if (signal?.aborted) return;
      setGroupings(found.groupings); setMayAdd(found.open); setMoments(schedule.filter((moment) => !moment.removed)); setUnread(false);
    } catch { if (!signal?.aborted) setUnread(true); }
  }, [cohortId]);
  useEffect(() => {
    const controller = new AbortController();
    setGroupings(null); setOpen(null); setTrouble(null);
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);
  useAgainByItself(unread, () => load());

  const change = async (at: string, work: () => Promise<GroupingsChanged>, done: () => void) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true); setTrouble(null);
    try {
      const result = await work();
      if (result.ok) { setGroupings(result.groupings); done(); return; }
      setTrouble({ at, key: WHY_NOT[result.reason] });
      if (result.reason === "gone" || result.reason === "held") await load();
      if (result.reason === "gone") { setOpen(null); setTrouble({ at: "page", key: WHY_NOT.gone }); }
    } catch (error) { setTrouble({ at, key: mayGoYet(error) ? "worldPressAgain" : "consoleGroupingGone" }); if (!mayGoYet(error)) await load(); }
    finally { busyRef.current = false; setBusy(false); }
  };
  const troubleAt = (at: string) => trouble?.at === at ? <p className="waka-cohort-saver" role="alert" data-trouble>{say(trouble.key)}</p> : null;
  const momentsOf = (id: string) => moments.filter((moment) => moment.groupingId === id);

  return (
    <ConsoleFrame locale={locale} programName={programName} back={{ kind: "back", onBack }} gesture={`${base}/groupings`}>
      <h1 className="waka-console-title">{say("consoleGroupings")}</h1>
      {!groupings ? null : mayAdd ? (
        <div className="waka-console-why">
          <p className="waka-cohort-saver">{say("consoleGroupingsPlain")}</p>
          <p className="waka-cohort-saver">{say("consoleGroupingPasteHint")}</p>
        </div>
      ) : <p className="waka-cohort-saver" data-not-open>{say("consoleGroupingsNotOpen")}</p>}
      {troubleAt("page")}
      {unread && !groupings ? <p className="waka-cohort-saver" role="status">{say("worldReadsItself")}</p> : null}
      {!groupings ? null : KINDS.map(({ kind, title, paste }) => {
        const rows = groupings.filter((one) => one.kind === kind);
        if (!mayAdd && !rows.length) return null;
        return (
          <section key={kind} className="waka-console-part" data-groupings={kind}>
            <h2 className="waka-became-what">{say(title)}</h2>
            {rows.length ? (
              <ul className="waka-week-list">
                {rows.map((one) => {
                  const uses = momentsOf(one.id);
                  if (open?.id !== one.id) {
                    const about = [one.people === null ? null : one.people === 1 ? say("adminProgramOnePerson") : formatMessage(locale, "adminProgramPeople", { count: one.people }), ...uses.map((moment) => moment.title)].filter(Boolean).join(" · ");
                    return (
                      <li key={one.id}>
                        <button type="button" className="waka-cohort-moment" data-grouping={one.id} aria-expanded={false}
                          onClick={() => { setTrouble(null); setOpen({ id: one.id, label: one.label, removing: false }); }}>
                          <span lang={textLang(one.label)}>{one.label}</span>
                          {about ? <span className="waka-cohort-when" lang={textLang(about)}>{about}</span> : null}
                        </button>
                      </li>
                    );
                  }
                  const inTheWay = open.removing && uses.length > 0;
                  return (
                    <li key={one.id} className="waka-grouping-open" data-grouping-open={one.id}>
                      <label className="waka-console-field">
                        <span>{say("consoleGroupingName")}</span>
                        <input className="field-input" autoFocus value={open.label} maxLength={GROUPING_LABEL_MAX} lang={textLang(open.label)}
                          onChange={(event) => { setTrouble(null); setOpen({ ...open, label: event.target.value }); }} />
                      </label>
                      {inTheWay ? (
                        <div className="waka-bc-confirm" role="status" data-in-the-way>
                          <p className="waka-bc-error">{say("consoleGroupingInTheWay")}</p>
                          <div className="waka-console-row">
                            {uses.map((moment) => <Link key={moment.id} className="waka-console-button" to={`${base}/talks/${moment.id}`} lang={textLang(moment.title)}>{moment.title}</Link>)}
                          </div>
                        </div>
                      ) : open.removing ? <p className="waka-bc-error" role="status" data-remove-confirm>{say("consoleGroupingRemoveConfirm")}</p> : null}
                      {inTheWay ? null : troubleAt(one.id)}
                      <div className="waka-console-row">
                        {open.removing ? null : (
                          <button type="button" className="waka-console-button" data-act="rename" aria-busy={busy || undefined} disabled={busy || !open.label.trim() || open.label.trim() === one.label}
                            onClick={() => void change(one.id, () => renameGrouping(cohortId, one.id, open.label), () => setOpen(null))}>{say("consoleTalkSave")}</button>
                        )}
                        {inTheWay ? null : (
                          <button type="button" className="waka-console-button" data-act={open.removing ? "confirm-remove" : "remove"} aria-busy={open.removing && busy ? true : undefined} disabled={busy}
                            onClick={() => (open.removing ? void change(one.id, () => removeGrouping(cohortId, one.id), () => setOpen(null)) : setOpen({ ...open, removing: true }))}>{say("consoleGroupingRemove")}</button>
                        )}
                        <button type="button" className="waka-console-button" data-act="close" disabled={busy} onClick={() => { setTrouble(null); setOpen(null); }}>{say("broadcastCancelEdit")}</button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            ) : null}
            {rows.some((one) => one.people === null) ? <p className="waka-cohort-saver" data-hidden-totals>{say("consoleGroupingHidden")}</p> : null}
            {mayAdd ? <form className="waka-grouping-add" onSubmit={(event) => { event.preventDefault(); void change(kind, () => addGroupings(cohortId, kind, typed[kind]), () => setTyped((was) => ({ ...was, [kind]: "" }))); }}>
              <textarea className="field-input" data-paste={kind} rows={Math.min(6, Math.max(1, typed[kind].split("\n").length))} value={typed[kind]} aria-label={say(paste)} placeholder={say(paste)}
                lang={textLang(typed[kind])} onChange={(event) => { setTrouble(null); setTyped((was) => ({ ...was, [kind]: event.target.value })); }} />
              <button type="submit" className="waka-console-button" data-act={`add-${kind}`} aria-busy={busy || undefined} disabled={busy || !typed[kind].trim()}>{say("consoleGroupingAdd")}</button>
            </form> : null}
            {troubleAt(kind)}
          </section>
        );
      })}
    </ConsoleFrame>
  );
}
