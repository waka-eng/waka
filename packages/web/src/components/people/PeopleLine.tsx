/**
 * ═══ TURNING ON FINDING PEOPLE (goal `people-you-share-it-with`, slice 1) ═══
 *
 * One page, in Settings and from WAKA's offer at home. It is the card somebody
 * else will be shown, with nothing beside it that they will not see: a colour,
 * and one line. Under it, what is never shown and who reads what. Then one
 * press. Nothing about this person leaves before that press.
 *
 * THE CARD IS THE WHOLE EXPLANATION, so it is the same card before and after:
 * on, it is what is seen now, and its line can be changed or the looking
 * stopped. The line is their own words, a thought of theirs or one they write.
 *
 * WHAT MOVES: pressing "this is me" sends the creature in the card out to look,
 * once. With reduced motion it is said and nothing moves.
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type FormEvent, type Ref } from "react";

import { CREATURE_PRESENT } from "../../character/sizes";
import { useAgainByItself } from "../../lib/again-by-itself";
import { ApiError } from "../../lib/api/http";
import { fetchPeople, setFinding, type ApiPeopleFinding, type ApiPeopleStopped } from "../../lib/api/people";
import type { SupportedLocale } from "../../lib/locales";
import { colourLight } from "../../lib/people-colour";
import { peopleSay, type PeopleWord } from "../../lib/people-words";
import { textLang } from "../../lib/text-lang";
import { Companion } from "../Companion";
import { SettingsFrame, SettingsWait } from "../SettingsFrame";
import "../../styles/people.css";

/** The server's own limit (`PEOPLE_LINE_MAX`). */
const LINE_MAX = 120;
const RULES: PeopleWord[] = ["ruleHidden", "ruleYes", "ruleClose", "ruleWaka", "ruleHeld", "ruleAdult"];
interface Draft { line: string; from: string | null }

export function PeopleLine({ locale, back, onDone, titleRef }: {
  locale: SupportedLocale;
  back: { kind: "back" | "close"; onBack: () => void };
  /** Home, where WAKA says whom it met. */
  onDone: () => void;
  titleRef?: Ref<HTMLHeadingElement>;
}): JSX.Element {
  const say = peopleSay(locale);
  const [state, setState] = useState<ApiPeopleFinding | ApiPeopleStopped | null>(null);
  const [unread, setUnread] = useState(false);
  const [draft, setDraft] = useState<Draft>({ line: "", from: null });
  const [editing, setEditing] = useState(false);
  const [turn, setTurn] = useState(0);
  const [out, setOut] = useState(false);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<PeopleWord | null>(null);
  const alive = useRef(true), field = useRef<HTMLTextAreaElement>(null), act = useRef<HTMLButtonElement>(null);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const land = useCallback((next: ApiPeopleFinding | ApiPeopleStopped) => {
    setState(next); setUnread(false);
    if ("stopped" in next) return;
    const first = next.finding.lineGone ? undefined : next.thoughts.find((one) => one.line.length <= LINE_MAX);
    const line = next.finding.line ?? first?.line ?? "";
    setDraft({ line, from: next.finding.line ? null : first?.id ?? null });
    setEditing(!line);
  }, []);
  const load = useCallback(() => fetchPeople().then((next) => { if (alive.current) land(next); }, () => { if (alive.current) setUnread(true); }), [land]);
  useEffect(() => { void load(); }, [load]);
  useAgainByItself(unread, load);
  useEffect(() => { if (editing && state) field.current?.focus({ preventScroll: true }); }, [editing, state]);

  const change = async (next: Parameters<typeof setFinding>[0]): Promise<boolean> => {
    if (busy) return false;
    setBusy(true); setTrouble(null);
    try { const now = await setFinding(next); if (alive.current) land(now); return true; }
    catch (error) {
      if (!alive.current) return false;
      /* Changed on another device, or no longer theirs to use: what is true now is read, never written over. */
      const moved = error instanceof ApiError && (error.status === 409 || error.status === 403);
      setTrouble(moved ? "elsewhere" : "failed");
      if (moved) await load();
      return false;
    } finally { if (alive.current) setBusy(false); }
  };

  const frame = (children: React.ReactNode) => <SettingsFrame locale={locale} back={back} titleRef={titleRef} title={say("title")}>{children}</SettingsFrame>;
  if (!state) return frame(unread
    ? <p className="waka-account-failed" role="alert">{say("notReached")}{" "}<button type="button" className="waka-over-clear" onClick={() => void load()}>{say("again")}</button></p>
    : <SettingsWait words={say("title")} />);
  if ("stopped" in state) return frame(<p className="waka-people-rule" data-people-stopped>{state.stopped.text}{" "}<a href={`mailto:${state.stopped.writeTo}`}>{state.stopped.writeTo}</a></p>);

  const { finding, thoughts, seenAs } = state;
  const colour = seenAs.colours[turn % seenAs.colours.length]!, light = colourLight(colour);
  const written = draft.line.trim(), others = thoughts.filter((one) => one.line !== written && one.line.length <= LINE_MAX);
  const start = async () => { if (await change({ on: true, line: written, from: draft.from, revision: finding.revision })) setOut(true); };
  const settle = async (event: FormEvent) => {
    event.preventDefault();
    if (!written) return;
    if (!finding.on) { setEditing(false); requestAnimationFrame(() => act.current?.focus({ preventScroll: true })); return; }
    await change({ on: true, line: written, from: draft.from, revision: finding.revision });
  };
  const leaveEdit = () => { setTrouble(null); land(state); };
  const hasLine = Boolean(finding.line ?? (finding.lineGone ? null : thoughts[0]));

  return frame(<div className="waka-people" style={{ "--one": light.join(" ") } as CSSProperties}>
    <section className="waka-people-card" data-out={out ? "" : undefined} aria-label={say("seen")}>
      <p className="waka-people-seen">{out ? null : say("seen")}</p>
      <span className="waka-people-one"><Companion size={CREATURE_PRESENT} lavender={light} pressable={false} label={colour.name} /></span>
      {out ? <div role="status" className="waka-people-out"><p className="waka-people-says">{say("out")}</p><p className="waka-people-fine">{say("outFine")}</p></div> : <>
        <p className="waka-people-name">{colour.name}</p>
        {editing ? (
          <form className="waka-people-edit" onSubmit={(event) => void settle(event)}>
            <textarea ref={field} rows={2} maxLength={LINE_MAX} value={draft.line} aria-label={say("editField")} placeholder={say("editHint")} disabled={busy}
              onChange={(event) => setDraft({ line: event.target.value.replace(/\n/gu, " "), from: event.target.value.trim() ? draft.from : null })}
              onKeyDown={(event) => { if (event.key === "Enter" && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } else if (event.key === "Escape" && hasLine) { event.stopPropagation(); leaveEdit(); } }} />
            {others.length ? <div className="waka-people-others" role="group" aria-label={say("or")}>
              <p className="waka-people-fine">{say("or")}</p>
              {others.map((one) => <button key={one.id} type="button" lang={textLang(one.line)} disabled={busy} onClick={() => { setDraft({ line: one.line, from: one.id }); field.current?.focus({ preventScroll: true }); }}>{one.line}</button>)}
            </div> : null}
            <div className="waka-people-acts">
              {hasLine ? <button type="button" disabled={busy} onClick={leaveEdit}>{say("cancel")}</button> : null}
              <button type="submit" data-people-act="line" disabled={busy || !written}>{say("editDone")}</button>
            </div>
          </form>
        ) : <>
          <p className="waka-people-line" lang={textLang(written)}>{written}</p>
          <div className="waka-people-acts">
            <button type="button" data-people-act="edit" disabled={busy} onClick={() => { setTrouble(null); setEditing(true); }}>{say("edit")}</button>
            <button type="button" data-people-act="colour" onClick={() => setTurn(turn + 1)}>{say("colourAgain")}</button>
          </div>
        </>}
      </>}
    </section>
    {trouble ? <p className="waka-account-failed" role="alert">{say(trouble)}</p> : null}
    {out ? <button type="button" className="waka-people-go" data-people-act="home" onClick={onDone}>{say("home")}</button> : editing ? (finding.lineGone ? <p className="waka-people-rule">{say("lineGone")}</p> : null) : <>
      {finding.on ? <p className="waka-people-rule" role="status">{say(finding.thoughtChanged ? "changed" : "looking")}</p> : null}
      <p className="waka-people-rule">{say("asColour")}{seenAs.name ? <> {say("asName", { name: seenAs.name })}</> : null}</p>
      {finding.on ? null : <button ref={act} type="button" className="waka-people-go" data-people-act="on" data-settings-commit disabled={busy || !written} onClick={() => void start()}>{say("turnOn")}</button>}
      <ul className="waka-people-rules">{RULES.map((rule) => <li key={rule} className="waka-people-rule">{say(rule)}</li>)}</ul>
      {finding.on ? <>
        <button type="button" className="waka-people-go" data-people-act="off" data-settings-commit disabled={busy} onClick={() => void change({ on: false, revision: finding.revision })}>{say("turnOff")}</button>
        <p className="waka-people-fine">{say("turnOffFine")}</p>
      </> : null}
    </>}
  </div>);
}
