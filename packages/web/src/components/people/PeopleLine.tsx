/**
 * ═══ TURNING ON FINDING PEOPLE (goal `people-you-share-it-with`, slice 1) ═══
 *
 * Two short steps, in Settings and from WAKA's offer at home.
 *
 *   how I am seen   the card somebody else will be shown, with nothing beside it that
 *                   they will not see: a colour, and one line of my own. "Show me like this."
 *   what to know    five short sentences at reading size, whole on a phone, and the one
 *                   press that turns it on LAST. Everything else is one row away.
 *
 * WHY TWO: on one page what a person agrees to stood under the button, in small grey
 * rows, off the screen. A yes given before it could be read is not a yes. Nothing about
 * this person leaves before the last press.
 *
 * ON, it is the card again, what is seen now: its line can be changed or the looking
 * stopped, and what to know is still one row away.
 *
 * THERE IS NO PAGE FOR HAVING PRESSED IT. They are home at once, and WAKA says there
 * that it goes, and goes (`PeopleDoor`).
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type MutableRefObject, type Ref } from "react";

import { CREATURE_PRESENT } from "../../character/sizes";
import { useAgainByItself } from "../../lib/again-by-itself";
import { ApiError } from "../../lib/api/http";
import { fetchPeople, setFinding, type ApiPeopleFinding, type ApiPeopleStopped } from "../../lib/api/people";
import { INTRODUCTIONS_CHANGED } from "../../lib/introductions";
import type { SupportedLocale } from "../../lib/locales";
import { colourLight } from "../../lib/people-colour";
import { refusedAs } from "../../lib/people-refused";
import { peopleSay, type PeopleWord } from "../../lib/people-words";
import { textLang } from "../../lib/text-lang";
import { keepTyped, leftUnanswered, lineKey, onlyTyped, readTyped, useRefusedHere, wordsSeen, wordsWent } from "../../lib/typed-answers";
import { useTyper } from "../../lib/use-typer";
import { Companion } from "../Companion";
import { SettingsFrame, SettingsWait } from "../SettingsFrame";
import { LineEdit, LINE_MAX, type LineDraft } from "./LineEdit";
import "../../styles/people.css";

/** All of what is agreed to that they must know first. At most five. */
const KNOW: PeopleWord[] = ["ruleHidden", "ruleClose", "knowYes", "ruleWaka", "knowHeld", "ruleAdult"];
const ALL: PeopleWord[] = ["ruleHidden", "ruleClose", "ruleYes", "ruleWaka", "ruleHeld", "ruleAdult"];

export function PeopleLine({ locale, back, onDone, stepBack, titleRef }: {
  locale: SupportedLocale;
  back: { kind: "back" | "close"; onBack: () => void };
  /** Home, where WAKA says whom it met. */
  onDone: () => void;
  /** Filled with this page's own way back while it stands past its first step: true when it took it. */
  stepBack?: MutableRefObject<(() => boolean) | null>;
  titleRef?: Ref<HTMLHeadingElement>;
}): JSX.Element {
  const say = peopleSay(locale);
  const [state, setState] = useState<ApiPeopleFinding | ApiPeopleStopped | null>(null);
  const [unread, setUnread] = useState(false);
  /* The line they type, over the one others see now, until the server has it. */
  const scope = useTyper(), refusedHere = useRefusedHere(scope), over = useRef(""), about = () => `peopleLine:${lineKey(over.current)}`;
  const [draft, setDraft] = useState<LineDraft>({ line: "", from: null });
  const [editing, setEditing] = useState(false);
  const [turn, setTurn] = useState(0);
  const [step, setStep] = useState<"seen" | "know" | "all">("seen"), from = useRef<"seen" | "know">("seen");
  const [help, setHelp] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<PeopleWord | null>(null);
  const alive = useRef(true), act = useRef<HTMLButtonElement>(null);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const stepUp = () => { if (step === "seen") return false; setTrouble(null); setStep(step === "all" ? from.current : "seen"); return true; };
  if (stepBack) stepBack.current = stepUp;
  useEffect(() => () => { if (stepBack) stepBack.current = null; }, [stepBack]);
  const first = useRef(true), top = useRef<HTMLDivElement>(null);
  /* A step is a page: read from its top, and said to somebody who listens. */
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    const page = top.current?.closest(".waka-account"); if (page) page.scrollTop = 0;
    page?.querySelector<HTMLElement>(".waka-surface-title")?.focus({ preventScroll: true });
  }, [step]);

  const land = useCallback((next: ApiPeopleFinding | ApiPeopleStopped) => {
    setState(next); setUnread(false);
    if ("stopped" in next) return;
    const first = next.finding.lineGone ? undefined : next.thoughts.find((one) => one.line.length <= LINE_MAX);
    const line = next.finding.line ?? first?.line ?? "";
    over.current = next.finding.line ?? ""; onlyTyped(scope, "peopleLine:", about()); wordsSeen(scope, about());
    const left = readTyped(scope, about())?.text;
    setDraft(left ? { line: left, from: null } : { line, from: next.finding.line ? null : first?.id ?? null });
    setEditing(!line || Boolean(left));
  }, [scope]); // eslint-disable-line react-hooks/exhaustive-deps
  const type = (next: LineDraft) => { setDraft(next); keepTyped(scope, about(), next.line === over.current ? null : { text: next.line }); };
  const load = useCallback(() => fetchPeople().then((next) => { if (alive.current) land(next); return next; }, () => { if (alive.current) setUnread(true); return null; }), [land]);
  useEffect(() => { void load(); }, [load]);
  useAgainByItself(unread, () => load().then(() => undefined));

  const change = async (next: Parameters<typeof setFinding>[0]): Promise<boolean> => {
    if (busy) return false;
    const was = about(), before = over.current;
    setBusy(true); setTrouble(null); refusedHere(was, null);
    try { const now = await setFinding(next); if (next.line) wordsWent(scope, was, next.line); if (alive.current) { land(now); setHelp(now.help ?? null); } return !now.help; }
    catch (error) {
      if (!alive.current) { if (next.line) void leftUnanswered(scope, was, next.line, async () => { const now = await fetchPeople(); return !("stopped" in now) && (now.finding.line ?? "") !== before; }); return false; }
      /* Changed on another device, or no longer theirs to use: what is true now is read, never written over. */
      const moved = error instanceof ApiError && (error.status === 409 || error.status === 403);
      const refused = refusedAs(error);
      setTrouble(moved ? "elsewhere" : refused.word ?? "failed"); setHelp(refused.help);
      if (!moved && !refused.word && next.line) refusedHere(was, next.line);
      const now = moved ? await load() : null;
      /* What they typed stays in the field, under what the other device says now; Cancel takes that one. */
      if (alive.current && now && !("stopped" in now) && next.line && next.line !== now.finding.line) {
        type({ line: draft.line, from: null }); setEditing(true); if (now.finding.line) setTrouble("elsewhereLine");
      }
      return false;
    } finally { if (alive.current) setBusy(false); }
  };

  const frame = (children: React.ReactNode) => <SettingsFrame locale={locale} titleRef={titleRef} title={say(step === "know" ? "knowTitle" : step === "all" ? "allTitle" : "title")}
    back={step === "seen" ? back : { kind: "back", onBack: () => void stepUp() }}>{children}</SettingsFrame>;
  if (!state) return frame(unread
    ? <p className="waka-account-failed" role="alert">{say("notReached")}{" "}<button type="button" className="waka-over-clear" onClick={() => void load()}>{say("again")}</button></p>
    : <SettingsWait words={say("title")} />);
  if ("stopped" in state) return frame(<p className="waka-people-rule" data-people-stopped>{state.stopped.text}{" "}<a href={`mailto:${state.stopped.writeTo}`}>{state.stopped.writeTo}</a></p>);

  const { finding, thoughts, seenAs } = state;
  const colour = seenAs.colours[turn % seenAs.colours.length]!, light = colourLight(colour);
  const written = draft.line.trim();
  const start = async () => { if (await change({ on: true, line: written, from: draft.from, revision: finding.revision })) {
    window.dispatchEvent(new CustomEvent(INTRODUCTIONS_CHANGED, { detail: { source: "people" } })); onDone();
  } else if (alive.current) setStep("seen"); };
  const settle = async () => {
    if (!finding.on) { setEditing(false); requestAnimationFrame(() => act.current?.focus({ preventScroll: true })); return; }
    await change({ on: true, line: written, from: draft.from, revision: finding.revision });
  };
  const leaveEdit = () => { setTrouble(null); keepTyped(scope, about(), null); land(state); };
  const hasLine = Boolean(finding.line ?? (finding.lineGone ? null : thoughts[0]));

  const rules = (list: PeopleWord[], className: string) => <ul className={className}>{list.map((rule) => <li key={rule}>{say(rule)}</li>)}</ul>;
  const row = (label: PeopleWord, to: "know" | "all") => <button type="button" className="waka-people-row" data-people-act={to} onClick={() => { if (step !== "all") from.current = step; setStep(to); }}>{say(label)}</button>;

  if (step === "all") return frame(<div ref={top} className="waka-people">{rules(ALL, "waka-people-know")}</div>);
  if (step === "know") return frame(<div ref={top} className="waka-people waka-people--act">
    {rules(KNOW, "waka-people-know")}
    {row("knowAll", "all")}
    {trouble ? <p className="waka-account-failed" role="alert">{say(trouble, { line: finding.line ?? "" })}</p> : null}
    <button type="button" className="waka-people-go" data-people-act="on" data-settings-commit disabled={busy || !written} onClick={() => void start()}>{say("turnOn")}</button>
  </div>);
  const asks = !finding.on && !editing;
  return frame(<div ref={top} className={`waka-people${asks ? " waka-people--act" : ""}`} style={{ "--one": light.join(" ") } as CSSProperties}>
    <section className="waka-people-card" aria-label={say("seen")}>
      <p className="waka-people-seen">{say("seen")}</p>
      <span className="waka-people-one"><Companion size={CREATURE_PRESENT} lavender={light} pressable={false} label={colour.name} /></span>
      <p className="waka-people-name">{colour.name}</p>
      {editing ? (
        <LineEdit locale={locale} draft={draft} thoughts={thoughts} busy={busy} onDraft={type} onDone={() => void settle()} onCancel={hasLine ? leaveEdit : null} />
      ) : <>
        <p className="waka-people-line" lang={textLang(written)}>{written}</p>
        <div className="waka-people-acts">
          <button type="button" data-people-act="edit" disabled={busy} onClick={() => { setTrouble(null); setEditing(true); }}>{say("edit")}</button>
          <button type="button" data-people-act="colour" onClick={() => setTurn(turn + 1)}>{say("colourAgain")}</button>
        </div>
      </>}
    </section>
    {help ? <p className="waka-people-rule waka-people-help" role="alert">{help}</p> : null}
    {trouble ? <p className="waka-account-failed" role="alert">{say(trouble, { line: finding.line ?? "" })}</p> : null}
    {editing ? (finding.lineGone ? <p className="waka-people-rule">{say("lineGone")}</p> : null) : <>
      {finding.on ? <p className="waka-people-rule" role="status">{say(finding.thoughtChanged ? "changed" : "looking")}</p> : null}
      <p className="waka-people-rule">{say("asColour")}{seenAs.name ? <> {say("asName", { name: seenAs.name })}</> : null}</p>
      {finding.on ? <>
        {row("knowAll", "all")}
        <button type="button" className="waka-people-go" data-people-act="off" data-settings-commit disabled={busy} onClick={() => void change({ on: false, revision: finding.revision })}>{say("turnOff")}</button>
        <p className="waka-people-fine">{say("turnOffFine")}</p>
      </> : <button ref={act} type="button" className="waka-people-go" data-people-act="know" disabled={busy || !written} onClick={() => { from.current = "seen"; setStep("know"); }}>{say("seenYes")}</button>}
    </>}
  </div>);
}
