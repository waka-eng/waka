/**
 * ═══ TWO LINES, FACE TO FACE (goal `people-you-share-it-with`, slice 2) ═══
 *
 * Mine as they read it, theirs as they chose to show it, and one press. The colour
 * and the side say whose is whose, and so do the names under them, so nobody has
 * to tell two colours apart.
 *
 * MY LINE IS CHANGED HERE, before a yes and not after: it is the one line they
 * hold, everywhere it is seen, and it goes only when "this line" is pressed.
 * With no line of mine there is nothing for them to say yes to, so it is asked
 * for first.
 *
 * A LINE THAT SHOULD NOT BE THERE is reported from here, and that is a no as well: the two
 * are apart from then on. Only the reason is asked, and the line goes with it by itself.
 *
 * A NO LEAVES NO TRACE they could read. What is promised is only what is true: the
 * answer is shown to nobody. A talk that never opens can still be guessed at.
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { createPortal } from "react-dom";

import { CREATURE_MARK } from "../../character/sizes";
import { useAgainByItself } from "../../lib/again-by-itself";
import { ApiError } from "../../lib/api/http";
import { answerFound, fetchPeople, reportFound, setFinding, type ApiPeople, type ApiPeopleColour, type ApiPeopleFound, type ApiPeopleReason } from "../../lib/api/people";
import type { SupportedLocale } from "../../lib/locales";
import { colourLight } from "../../lib/people-colour";
import { refusedAs } from "../../lib/people-refused";
import { peopleSay, type PeopleWord } from "../../lib/people-words";
import { textLang } from "../../lib/text-lang";
import { keepTyped, leftUnanswered, lineKey, onlyTyped, readTyped, useRefusedHere, wordsSeen, wordsWent } from "../../lib/typed-answers";
import { useTyper } from "../../lib/use-typer";
import { Companion } from "../Companion";
import { DialogSurface } from "../DialogSurface";
import { SettingsWait } from "../SettingsFrame";
import { SurfaceHeader } from "../SurfaceHeader";
import { LineEdit, type LineDraft } from "./LineEdit";
import { PeopleReasons } from "./PeopleReasons";

export type PairAnswer = { kind: "no" | "passed" | "reported" | "tooMany" } | { kind: "waiting" | "open"; name: string; colour: ApiPeopleColour; chat?: string };

export function PeoplePair({ id, locale, onClose, onAnswered }: { id: string; locale: SupportedLocale; onClose: () => void; onAnswered: (what: PairAnswer) => void }): JSX.Element {
  const say = peopleSay(locale);
  const [state, setState] = useState<{ me: ApiPeople; found: ApiPeopleFound } | null>(null);
  const [unread, setUnread] = useState(false);
  const [draft, setDraft] = useState<LineDraft | null>(null);
  /* The line they type, over the one others see now, until the server has it (as in `PeopleLine`). */
  const scope = useTyper(), refusedHere = useRefusedHere(scope), over = useRef(""), about = () => `peopleLine:${lineKey(over.current)}`;
  const type = (next: LineDraft) => { setDraft(next); keepTyped(scope, about(), next.line === over.current ? null : { text: next.line }); };
  const [busy, setBusy] = useState(false);
  const [reporting, setReporting] = useState(false);
  /** Where help is, for them alone: with their line taken or refused. */
  const [help, setHelp] = useState<string | null>(null);
  const [trouble, setTrouble] = useState<PeopleWord | null>(null);
  const alive = useRef(true), told = useRef(onAnswered);
  told.current = onAnswered;
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const load = useCallback(() => fetchPeople().then((next) => {
    if (!alive.current) return;
    const found = "stopped" in next ? undefined : next.found.find((one) => one.id === id && one.state === "asked" && one.person);
    if ("stopped" in next || !found) { told.current({ kind: "passed" }); return; }
    setUnread(false); setState({ me: next, found });
    over.current = next.finding.line ?? ""; onlyTyped(scope, "peopleLine:", about()); wordsSeen(scope, about());
    const left = readTyped(scope, about())?.text;
    setDraft(left ? { line: left, from: null } : next.finding.line ? null : { line: "", from: null });
    return next;
  }, () => { if (alive.current) setUnread(true); return undefined; }), [id]);
  useEffect(() => { void load(); }, [load]);
  useAgainByItself(unread, () => load().then(() => undefined));

  const keepLine = async () => {
    if (!state || !draft || busy) return;
    const was = about(), before = over.current, sent = draft.line.trim();
    setBusy(true); setTrouble(null); refusedHere(was, null);
    try {
      const now = await setFinding({ on: true, line: draft.line.trim(), from: draft.from, revision: state.me.finding.revision });
      wordsWent(scope, was, sent); over.current = now.finding.line ?? "";
      if (alive.current) { setState({ ...state, me: { ...state.me, ...now } }); setDraft(null); setHelp(now.help ?? null); }
    } catch (error) {
      if (!alive.current) { void leftUnanswered(scope, was, sent, async () => { const now = await fetchPeople(); return !("stopped" in now) && (now.finding.line ?? "") !== before; }); return; }
      const moved = error instanceof ApiError && error.status === 409;
      const refused = refusedAs(error);
      setTrouble(moved ? "elsewhere" : refused.word ?? "failed"); setHelp(refused.help);
      if (!moved && !refused.word) refusedHere(was, sent);
      const now = moved ? await load() : null;
      /* What they typed stays in the field, under what the other device says now; Cancel takes that one. */
      if (alive.current && now && !("stopped" in now)) { type({ line: draft.line, from: null }); if (now.finding.line) setTrouble("elsewhereLine"); }
    } finally { if (alive.current) setBusy(false); }
  };
  const answer = async (yes: boolean) => {
    if (!state || busy) return;
    setBusy(true); setTrouble(null);
    try {
      const { chat } = await answerFound(id, yes ? "yes" : "no"), them = state.found.person!;
      told.current(yes ? { kind: chat ? "open" : "waiting", name: them.name ?? them.colour.name, colour: them.colour, chat: chat?.id } : { kind: "no" });
    } catch (error) {
      if (!alive.current) return;
      setBusy(false);
      if (error instanceof ApiError && [403, 404, 410].includes(error.status)) told.current({ kind: "passed" }); else setTrouble("failed");
    }
  };

  const report = async (reason: ApiPeopleReason) => {
    if (busy) return;
    setBusy(true); setTrouble(null);
    try { await reportFound(id, reason); told.current({ kind: "reported" }); }
    catch (error) {
      if (!alive.current) return;
      setBusy(false);
      /* Too many today, and they are apart all the same. Anything else did not arrive: said so, and the reasons stay to be pressed. */
      if (refusedAs(error).word === "tooMany") told.current({ kind: "tooMany" }); else setTrouble("reportFailed");
    }
  };
  const up = reporting ? () => { setReporting(false); setTrouble(null); } : onClose;

  const them = state?.found.person, line = state?.me.finding.line ?? null;
  /* Out of home's own layers: its bar and its corner stand above everything drawn among them. */
  return createPortal(
    <DialogSurface className="waka-people-page" focusFirst={false} escapeLeavesAsModal={false} aria-label={say("pairTitle")} onClose={up} data-jar-chrome="1" data-jar-interactive="1" data-people-pair>
      <SurfaceHeader locale={locale} back={{ kind: reporting ? "back" : "close", onBack: up }} {...(reporting ? { title: say("reportWhy") } : { srTitle: say("pairTitle") })} />
      {reporting && them ? <div className="waka-people waka-people-pair" data-people-report>
        <Side colour={them.colour} name={them.name ?? them.colour.name} side="theirs">{them.line ? <p className="waka-people-lit" lang={textLang(them.line)}>{them.line}</p> : null}</Side>
        <p className="waka-people-rule">{say("reportLineFine")}</p>
        {trouble ? <p className="waka-account-failed" role="alert">{say(trouble, { line: state.me.finding.line ?? "" })}</p> : null}
        <PeopleReasons locale={locale} busy={busy} onPick={(reason) => void report(reason)} />
      </div> : !state || !them ? unread
        ? <p className="waka-account-failed" role="alert">{say("notReached")}{" "}<button type="button" className="waka-over-clear" onClick={() => void load()}>{say("again")}</button></p>
        : <SettingsWait words={say("pairTitle")} />
      : <div className="waka-people waka-people-pair">
        <Side colour={state.found.me} name={say("me")} side="mine">
          {draft ? <>
            {line ? null : <p className="waka-people-rule">{say("mineNone")}</p>}
            <LineEdit locale={locale} draft={draft} thoughts={state.me.thoughts} busy={busy} onDraft={type} onDone={() => void keepLine()} onCancel={line ? () => { keepTyped(scope, about(), null); setDraft(null); setTrouble(null); } : null} />
          </> : <>
            <p className="waka-people-lit" lang={textLang(line ?? "")}>{line}</p>
            <p className="waka-people-fine">{say("mine")}{" "}<button type="button" data-people-act="swap" disabled={busy} onClick={() => setDraft({ line: line ?? "", from: null })}>{say("swap")}</button></p>
          </>}
        </Side>
        <Side colour={them.colour} name={them.name ?? them.colour.name} side="theirs">
          {them.line ? <p className="waka-people-lit" lang={textLang(them.line)}>{them.line}</p> : <p className="waka-people-rule">{say("theirsNone")}</p>}
        </Side>
        {help ? <p className="waka-people-rule waka-people-help" role="alert">{help}</p> : null}
        {trouble ? <p className="waka-account-failed" role="alert">{say(trouble, { line: state.me.finding.line ?? "" })}</p> : null}
        {draft ? null : <div className="waka-people-answer">
          <p className="waka-people-fine">{say("pairRule")}</p>
          <button type="button" className="waka-people-go" data-people-act="yes" disabled={busy} onClick={() => void answer(true)}>{say("pairYes")}</button>
          <span className="waka-people-acts"><button type="button" data-people-act="no" disabled={busy} onClick={() => void answer(false)}>{say("pairNo")}</button><button type="button" data-people-act="report" disabled={busy} onClick={() => { setTrouble(null); setReporting(true); }}>{say("report")}</button></span>
        </div>}
      </div>}
    </DialogSurface>, document.body);
}

function Side({ colour, name, side, children }: { colour: ApiPeopleColour; name: string; side: "mine" | "theirs"; children: React.ReactNode }): JSX.Element {
  const light = colourLight(colour);
  return <section className="waka-people-side" data-side={side} aria-label={name} style={{ "--one": light.join(" ") } as CSSProperties}>
    <div className="waka-people-who"><span className="waka-people-body" aria-hidden="true"><Companion size={CREATURE_MARK} lavender={light} pressable={false} label="" /></span><p>{name}</p></div>
    <div className="waka-people-words">{children}</div>
  </section>;
}
