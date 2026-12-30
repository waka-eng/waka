/**
 * ═══ SOMEBODY AT THE DOOR (goal `people-you-share-it-with`, slice 2) ═══
 *
 * What WAKA says at home about other people, one thing at a time: its one offer to
 * look, somebody it found, and the one line that answers what was pressed.
 *
 * THEY COME TO THE EDGE, in the colour they have for this person, and wait there.
 * "Who is it?" opens the page where both lines stand (`PeoplePair`). "Later" is
 * not again today, on this device; it is no answer and nobody is told.
 *
 * TURNED ON, WAKA SAYS IT GOES, AND GOES: out of the edge of home and back in
 * (`PeopleOut`), once, on their press. With reduced motion it is only said.
 *
 * A YES IS SAID TO ONCE. "If they say yes too, I'll tell you": one press puts it
 * away and nothing waits anywhere. If it never comes, it goes as quietly.
 */
import { useState, type CSSProperties, type ReactNode } from "react";

import type { Introductions } from "../../lib/introductions";
import { answerFound, setFinding, type ApiPeopleColour } from "../../lib/api/people";
import type { SupportedLocale } from "../../lib/locales";
import { colourLight } from "../../lib/people-colour";
import { peopleSay } from "../../lib/people-words";
import { Companion } from "../Companion";
import { BubbleActs } from "../UnderWaka";
import { PeopleOut, type HomeCreature } from "./PeopleOut";
import { PeoplePair } from "./PeoplePair";
import "../../styles/people.css";

/** A guest is a little smaller than the one whose home it is. */
const GUEST_SCALE = 0.82;
interface Said { text: string; fine?: string; colour: ApiPeopleColour | null; chat?: string }

export function PeopleDoor({ intro, locale, size, onLook, onTalk, home, onAway }: {
  intro: Introductions; locale: SupportedLocale;
  /** WAKA's own drawn size, while home is what is on screen; otherwise null, and only an open page is drawn. */
  size: number | null;
  onLook: () => void;
  /** Into the talk both said yes to. */
  onTalk: (chat: string) => void;
  home: HomeCreature;
  /** WAKA is out: home draws none until it is back. */
  onAway: (away: boolean) => void;
}): JSX.Element | null {
  const say = peopleSay(locale), found = intro.people?.found ?? null;
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [said, setSaid] = useState<Said | null>(null);

  const [going, setGoing] = useState(false);
  const goOut = () => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !home.current?.creatureAt()) { intro.peopleSaid(); return; }
    setGoing(true);
  };
  const offered = (look: boolean) => {
    setBusy(true);
    /* Off, and answered. If that does not arrive it is offered another day, which is all it costs. */
    void setFinding({ on: false, revision: 0 }).catch(() => undefined).finally(() => { setBusy(false); intro.peopleAnswered(); if (look) onLook(); });
  };
  /** What came of a press, said here once; null: nothing to say. */
  const answered = (next: Said | null) => { setOpen(null); setSaid(next); intro.peopleAnswered(Boolean(next)); };
  const answerGroup = (answer: "yes" | "no") => {
    if (!found) return;
    setBusy(true);
    void answerFound(found.id, answer).then(({ chat }) => answered(answer === "no" ? null : { text: say(chat ? "openedGroup" : "waitingGroup"), fine: chat ? say("openedFine") : undefined, colour: null, chat: chat?.id }),
      () => answered({ text: say("passed"), colour: null })).finally(() => setBusy(false));
  };

  const bubble = (text: string, fine: string | null | undefined, acts: ReactNode) => (
    <div className="jar-char-bubble waka-intro-bubble" data-jar-chrome="1" data-jar-interactive="1" data-people-door>
      <span className="jar-char-bubble-body">
        <span className="jar-char-bubble-all"><span className="jar-char-bubble-reading" role={said || intro.peopleOut ? "status" : undefined}>{text}</span>
          {fine ? <span className="waka-intro-fine">{fine}</span> : null}</span>
        <BubbleActs>{acts}</BubbleActs>
      </span>
    </div>
  );
  const act = (name: string, label: string, onClick: () => void) => <button type="button" className="jar-char-bubble-act" data-people-act={name} disabled={busy} onClick={onClick}>{label}</button>;

  /** Both said yes: into it, or later. It is said again another day until they have been in. */
  const sit = (chat: string) => <>{act("sit", say("sit"), () => { setSaid(null); intro.peopleSaid(); onTalk(chat); })}{act("later", say("later"), () => { setSaid(null); intro.peopleSaid(); intro.peopleLater(chat); })}</>;
  const here = said ? said.colour : found?.kind === "two" ? found.colour : null;
  return <>
    {size !== null && here && !intro.peopleOut ? <PeopleGuest colour={here} size={size} inside={Boolean(said || found?.chat)} label={say("someone", { colour: here.name })} /> : null}
    {going ? <PeopleOut home={home} onAway={onAway} onBack={() => { setGoing(false); intro.peopleSaid(); }} /> : null}
    {size === null || going ? null
      : intro.peopleOut ? bubble(say("out"), say("outFine"), act("home", say("home"), goOut))
      : said?.chat ? bubble(said.text, said.fine, sit(said.chat))
      : said ? bubble(said.text, said.fine, act("good", say("good"), () => { setSaid(null); intro.peopleSaid(); }))
      : found?.chat ? bubble(found.colour ? say("opened", { name: found.colour.name }) : say("openedGroup"), say("openedFine"), sit(found.chat))
      : found?.kind === "two" ? bubble(say("knock"), null, <>{act("who", say("knockWho"), () => setOpen(found.id))}{act("later", say("later"), () => intro.peopleLater(found.id))}</>)
      : found ? bubble(say("knockGroup"), found.topic ? say("knockTopic", { topic: found.topic }) : null, <>{act("yes", say("groupYes"), () => answerGroup("yes"))}{act("no", say("pairNo"), () => answerGroup("no"))}</>)
      : intro.people?.offer ? bubble(say("offer"), say("offerFine"), <>{act("look", say("offerYes"), () => offered(true))}{act("no", say("offerNo"), () => offered(false))}</>)
      : null}
    {open ? <PeoplePair id={open} locale={locale} onClose={() => setOpen(null)} onAnswered={(what) => answered(
      what.kind === "waiting" ? { text: say("waiting", { name: what.name }), colour: null }
        : what.kind === "open" ? { text: say("opened", { name: what.name }), fine: say("openedFine"), colour: what.colour, chat: what.chat }
        : what.kind === "passed" || what.kind === "reported" || what.kind === "tooMany" ? { text: say(what.kind), colour: null } : null)} /> : null}
  </>;
}

/** Beside WAKA, or half in at the edge until they are asked in. On a wide screen the edge is a step away from WAKA, not the edge of the window. */
function PeopleGuest({ colour, size, inside, label }: { colour: ApiPeopleColour; size: number; inside: boolean; label: string }): JSX.Element {
  const guest = Math.round(size * GUEST_SCALE), light = colourLight(colour);
  return <span className="waka-people-guest" data-inside={inside ? "" : undefined} data-jar-chrome="1"
    style={{ "--guest": `${guest}px`, "--reach": `${Math.round(size * 0.66 + guest * 0.58)}px`, "--one": light.join(" ") } as CSSProperties}>
    <Companion size={guest} lavender={light} pressable={false} label={label} />
  </span>;
}
