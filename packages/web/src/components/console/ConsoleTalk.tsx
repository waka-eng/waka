/**
 * `/cohort-console/c/:groupId/talks/new` and `…/talks/:momentId` — Single talk editor.
 *
 * - Visible labels for Talk, Speaker, Starts, Ends, and whom it is for when
 *   the program has teams, buses or tours.
 * - Moving Starts shifts Ends by the previous duration automatically.
 * - Unsaved typing is kept per talk on this device (`keepTyped` / `readTyped`).
 * - Save re-reads the schedule first so talks added on other devices survive.
 * - Existing talks also show `TalkRecording` inline and a two-press Remove.
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { mayGoYet, useAgainByItself } from "../../lib/again-by-itself";
import { listCohortMoments, readGroupingTotals, type ApiCohortMoment, type ApiGroupingTotal } from "../../lib/api/cohorts";
import { removeOneTalk, saveOneTalk } from "../../lib/change-schedule";
import { t, type SupportedLocale } from "../../lib/i18n";
import type { ProfileStorageScope } from "../../lib/profile-storage";
import { textLang } from "../../lib/text-lang";
import { keepTyped, readTyped } from "../../lib/typed-answers";
import { instantOfWallTime, wallTimeIn } from "../../lib/words";
import { TalkRecording } from "../TalkRecording";
import { useConsoleBase } from "./console-base";
import { ConsoleFrame } from "./ConsoleFrame";

interface TalkFields {
  title: string;
  speaker: string;
  starts: string;
  ends: string;
  /** the one team, bus or tour it is for; empty is everybody's */
  forId: string;
}

function parseDraft(raw: string | undefined): TalkFields | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<TalkFields> | null;
    if (
      parsed &&
      typeof parsed.title === "string" &&
      typeof parsed.speaker === "string" &&
      typeof parsed.starts === "string" &&
      typeof parsed.ends === "string"
    ) {
      return { forId: "", ...parsed } as TalkFields;
    }
    return null;
  } catch {
    return null;
  }
}

export function ConsoleTalk({
  scope,
  cohortId,
  programName,
  timezone,
  momentId,
  locale,
  onBack,
  onDone,
}: {
  scope: ProfileStorageScope | null;
  cohortId: string;
  programName: string;
  timezone: string;
  momentId?: string;
  locale: SupportedLocale;
  onBack: () => void;
  onDone: () => void;
}): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const { base } = useConsoleBase(cohortId);
  const isNew = !momentId;
  const draftKey = `talk:${cohortId}:${momentId ?? "new"}`;

  const [loaded, setLoaded] = useState(false);
  const [unread, setUnread] = useState(false);
  const [missing, setMissing] = useState(false);
  const [recording, setRecording] = useState(false);
  const [savedSnapshot, setSavedSnapshot] = useState<TalkFields>({
    title: "",
    speaker: "",
    starts: "",
    ends: "",
    forId: "",
  });
  const [fields, setFields] = useState<TalkFields>({
    title: "",
    speaker: "",
    starts: "",
    ends: "",
    forId: "",
  });
  const [groupings, setGroupings] = useState<ApiGroupingTotal[] | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [status, setStatus] = useState<"" | "saved" | "not-saved" | "again" | "gone" | "held">("");
  const [confirmRemove, setConfirmRemove] = useState(false);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      try {
        const moments = await listCohortMoments(cohortId, signal);
        if (signal?.aborted) return;
        const draft = parseDraft(readTyped(scope, draftKey)?.text);
        if (isNew) {
          const lastEnd = moments.length ? Date.parse(moments[moments.length - 1]!.endsAt) : Number.NaN;
          const startMs = Number.isFinite(lastEnd) ? lastEnd : Date.now();
          const base: TalkFields = {
            title: "",
            speaker: "",
            starts: wallTimeIn(startMs, timezone),
            ends: wallTimeIn(startMs + 3_600_000, timezone),
            forId: "",
          };
          setSavedSnapshot(base);
          setFields(draft ?? base);
          setMissing(false);
          setRecording(false);
        } else {
          const found: ApiCohortMoment | undefined = moments.find((item) => item.id === momentId);
          if (!found) {
            setMissing(true);
            setLoaded(true);
            setUnread(false);
            return;
          }
          const base: TalkFields = {
            title: found.title,
            speaker: found.speaker ?? "",
            starts: wallTimeIn(Date.parse(found.startsAt), timezone),
            ends: wallTimeIn(Date.parse(found.endsAt), timezone),
            forId: found.groupingId ?? "",
          };
          setSavedSnapshot(base);
          setFields(draft ?? base);
          setRecording(Boolean(found.recording));
          setMissing(false);
        }
        setLoaded(true);
        setUnread(false);
      } catch {
        if (!signal?.aborted) setUnread(true);
      }
    },
    [cohortId, draftKey, isNew, momentId, scope, timezone],
  );

  useEffect(() => {
    const controller = new AbortController();
    setLoaded(false);
    setUnread(false);
    setMissing(false);
    setStatus("");
    setConfirmRemove(false);
    void load(controller.signal);
    readGroupingTotals(cohortId, controller.signal).then((found) => { if (!controller.signal.aborted) setGroupings(found); }, () => undefined);
    return () => controller.abort();
  }, [load]);

  useAgainByItself(unread, () => load());

  const dirty =
    fields.title !== savedSnapshot.title ||
    fields.speaker !== savedSnapshot.speaker ||
    fields.starts !== savedSnapshot.starts ||
    fields.ends !== savedSnapshot.ends ||
    fields.forId !== savedSnapshot.forId;

  const updateFields = (patch: Partial<TalkFields>) => {
    setFields((prev) => {
      const next = { ...prev, ...patch };
      /* Moving Starts shifts Ends by the previous duration automatically. */
      if (patch.starts !== undefined && patch.ends === undefined) {
        const oldStart = instantOfWallTime(prev.starts, timezone);
        const oldEnd = instantOfWallTime(prev.ends, timezone);
        const newStart = instantOfWallTime(patch.starts, timezone);
        if (Number.isFinite(oldStart) && Number.isFinite(oldEnd) && oldEnd > oldStart && Number.isFinite(newStart)) {
          next.ends = wallTimeIn(newStart + (oldEnd - oldStart), timezone);
        }
      }
      const changed =
        next.title !== savedSnapshot.title ||
        next.speaker !== savedSnapshot.speaker ||
        next.starts !== savedSnapshot.starts ||
        next.ends !== savedSnapshot.ends ||
        next.forId !== savedSnapshot.forId;
      keepTyped(scope, draftKey, changed ? { text: JSON.stringify(next) } : null);
      return next;
    });
    setStatus("");
  };

  const save = async () => {
    if (busyRef.current) return;
    const title = fields.title.trim();
    const startsMs = instantOfWallTime(fields.starts, timezone);
    const endsMs = instantOfWallTime(fields.ends, timezone);
    if (!title || !Number.isFinite(startsMs) || !Number.isFinite(endsMs) || endsMs <= startsMs) {
      setStatus("not-saved");
      return;
    }
    busyRef.current = true;
    setBusy(true);
    setStatus("");
    try {
      const result = await saveOneTalk(cohortId, {
        ...(momentId ? { id: momentId } : {}),
        title,
        speaker: fields.speaker.trim() || null,
        startsAt: new Date(startsMs).toISOString(),
        endsAt: new Date(endsMs).toISOString(),
        /* said only when the list was read: a schedule is never made everybody's by a list that did not load */
        ...(groupings ? { groupingId: groupings.some((one) => one.id === fields.forId) ? fields.forId : null } : {}),
      });
      if (!result.ok) {
        keepTyped(scope, draftKey, null);
        setStatus("gone");
        return;
      }
      keepTyped(scope, draftKey, null);
      if (isNew) {
        onDone();
        return;
      }
      const nextSnap: TalkFields = {
        title,
        speaker: fields.speaker.trim(),
        starts: fields.starts,
        ends: fields.ends,
        forId: fields.forId,
      };
      setSavedSnapshot(nextSnap);
      setFields(nextSnap);
      setStatus("saved");
    } catch (error) {
      setStatus(mayGoYet(error) ? "again" : "not-saved");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!momentId || busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setStatus("");
    try {
      const result = await removeOneTalk(cohortId, momentId);
      if (!result.ok) {
        setConfirmRemove(false);
        setStatus(result.reason === "held" ? "held" : "gone");
        return;
      }
      keepTyped(scope, draftKey, null);
      onDone();
    } catch {
      setConfirmRemove(false);
      setStatus("again");
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const gesture = `${base}/talks/${isNew ? "new" : momentId}`;

  return (
    <ConsoleFrame
      locale={locale}
      programName={programName}
      back={{ kind: "back", onBack }}
      gesture={gesture}
    >
      <h1 className="waka-console-title">
        {isNew ? say("consoleAddTalk") : fields.title || say("consoleTalkTitle")}
      </h1>

      {unread ? (
        <p className="waka-cohort-saver" role="status">
          {say("worldReadsItself")}
        </p>
      ) : missing ? (
        <p className="waka-cohort-saver" role="status" data-talk-gone>
          {say("consoleTalkGone")}
        </p>
      ) : !loaded ? null : (
        <>
          <section className="waka-console-part" data-talk-form>
            <label className="waka-console-field">
              <span>{say("consoleTalkTitle")}</span>
              <input
                className="field-input"
                value={fields.title}
                lang={textLang(fields.title)}
                onChange={(event) => updateFields({ title: event.target.value })}
              />
            </label>
            <label className="waka-console-field">
              <span>{say("consoleSpeaker")}</span>
              <input
                className="field-input"
                value={fields.speaker}
                lang={textLang(fields.speaker)}
                onChange={(event) => updateFields({ speaker: event.target.value })}
              />
            </label>
            <label className="waka-console-field">
              <span>{say("consoleStarts")}</span>
              <input
                className="field-input"
                type="datetime-local"
                value={fields.starts}
                onChange={(event) => updateFields({ starts: event.target.value })}
              />
            </label>
            <label className="waka-console-field">
              <span>{say("consoleEnds")}</span>
              <input
                className="field-input"
                type="datetime-local"
                value={fields.ends}
                onChange={(event) => updateFields({ ends: event.target.value })}
              />
            </label>
            {groupings?.length ? (
              <label className="waka-console-field">
                <span>{say("consoleTalkFor")}</span>
                <select className="field-input" data-talk-for value={fields.forId} onChange={(event) => updateFields({ forId: event.target.value })}>
                  <option value="">{say("consoleTalkForEveryone")}</option>
                  {([["team", "consoleTeams"], ["bus", "consoleBuses"], ["tour", "consoleTours"]] as const).map(([kind, title]) => (
                    groupings.some((one) => one.kind === kind) ? (
                      <optgroup key={kind} label={say(title)}>
                        {groupings.filter((one) => one.kind === kind).map((one) => <option key={one.id} value={one.id}>{one.label}</option>)}
                      </optgroup>
                    ) : null
                  ))}
                </select>
              </label>
            ) : null}
            <p className="waka-cohort-saver">{say("consoleTalkSaveHint")}</p>
            <div className="waka-console-row">
              <button
                type="button"
                className="waka-console-button"
                data-act="save-talk"
                aria-busy={busy || undefined}
                disabled={busy || (!isNew && !dirty)}
                onClick={() => void save()}
              >
                {say("consoleTalkSave")}
              </button>
            </div>
            {status || (!isNew && dirty) ? (
              <p className="waka-cohort-saver" role="status" data-talk-status>
                {say(
                  status === "saved"
                    ? "consoleTalkSaved"
                    : status === "again"
                      ? "worldPressAgain"
                      : status === "held"
                        ? "consoleTalkRemoveRefused"
                        : status === "gone"
                          ? "consoleTalkGone"
                          : status === "not-saved"
                            ? "consoleScheduleNotSaved"
                            : "consoleScheduleUnsaved",
                )}
              </p>
            ) : null}
          </section>

          {!isNew && momentId ? (
            <TalkRecording
              cohortId={cohortId}
              momentId={momentId}
              there={recording}
              starts={fields.starts}
              timezone={timezone}
              locale={locale}
            />
          ) : null}

          {!isNew && momentId ? (
            <section className="waka-console-part" data-remove-talk>
              {confirmRemove ? (
                <div className="waka-bc-confirm" role="status" data-remove-confirm>
                  <p className="waka-bc-error">{say("consoleTalkRemoveConfirm")}</p>
                  <div className="waka-console-row">
                    <button
                      type="button"
                      className="waka-console-button"
                      data-act="confirm-remove-talk"
                      aria-busy={busy || undefined}
                      disabled={busy}
                      onClick={() => void remove()}
                    >
                      {say("consoleRemoveTalk")}
                    </button>
                    <button
                      type="button"
                      className="waka-console-button"
                      disabled={busy}
                      onClick={() => setConfirmRemove(false)}
                    >
                      {say("broadcastCancelEdit")}
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className="waka-console-button"
                  data-act="remove-talk"
                  disabled={busy}
                  onClick={() => setConfirmRemove(true)}
                >
                  {say("consoleTalkRemoveButton")}
                </button>
              )}
            </section>
          ) : null}
        </>
      )}
    </ConsoleFrame>
  );
}
