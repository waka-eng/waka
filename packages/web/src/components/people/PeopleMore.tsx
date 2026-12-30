/**
 * WHO IS HERE, AND EVERY WAY OUT OF IT (goal `people-you-share-it-with`, slices 3 and 4).
 *
 * The talk's "⋯". Leaving, blocking and reporting are each found in two presses, in the
 * same quiet type as everything beside them, and each says what comes of it before it is
 * done. Somebody blocked or reported is not told, and that is said here.
 *
 * A report blocks at once. It carries what the two said, and nobody else's words.
 */
import { useEffect, useRef, useState, type CSSProperties, type MutableRefObject } from "react";

import type { ApiPeopleChat, ApiPeopleReason } from "../../lib/api/people";
import type { SupportedLocale } from "../../lib/locales";
import { colourLight } from "../../lib/people-colour";
import { peopleSay } from "../../lib/people-words";
import { SurfaceHeader } from "../SurfaceHeader";
import { nameOf } from "./PeopleAsk";
import { PeopleMark } from "./PeopleMark";
import { PeopleReasons } from "./PeopleReasons";

type Step = { at: "who" } | { at: "leave" } | { at: "away" } | { at: "choose"; person: string } | { at: "why"; person: string };

export function PeopleMore({ chat, locale, busy, nameAsked, onBack, onOthers, onNewLink, onCloseLink, stepUp, onName, onMute, onTakeBack, onLeave, onBlock, onReport }: {
  chat: ApiPeopleChat; locale: SupportedLocale; busy: boolean;
  /** Between two: the ask that shows both names, and whether I said yes to it. Null once names are shown. */
  nameAsked: { mine: boolean } | null;
  onBack: () => void;
  /** Between two: ask others too, in a group of its own. Its maker: a new link, or none. */
  onOthers?: () => void; onNewLink: () => void; onCloseLink: () => void;
  /** One step up inside this page, for Escape and the device's back. False: there is none. */
  stepUp: MutableRefObject<() => boolean>;
  onName: () => void; onMute: () => void; onTakeBack: () => void; onLeave: () => void;
  onBlock: (person: string) => void; onReport: (person: string, reason: ApiPeopleReason) => void;
}): JSX.Element {
  const say = peopleSay(locale), [step, setStep] = useState<Step>({ at: "who" }), top = useRef<HTMLHeadingElement>(null);
  useEffect(() => { top.current?.focus({ preventScroll: true }); }, [step]);
  const here = chat.people.filter((one) => one.here), two = chat.kind === "two", mine = chat.messages.some((one) => one.by === chat.me.id);
  const row = (name: string, label: string, onClick: () => void) => <button type="button" className="waka-people-way" data-people-act={name} disabled={busy} onClick={onClick}>{label}</button>;
  const back = () => { if (step.at === "who") onBack(); else setStep(step.at === "why" ? { at: "choose", person: step.person } : step.at === "choose" && !two ? { at: "away" } : { at: "who" }); };
  stepUp.current = () => { if (step.at === "who") return false; back(); return true; };
  useEffect(() => () => { stepUp.current = () => false; }, [stepUp]);
  const away = () => setStep(two ? { at: "choose", person: here[0]?.id ?? chat.people[0]?.id ?? chat.id } : { at: "away" });
  const title = step.at === "leave" ? say("leave") : step.at === "away" ? say("awayWho") : step.at === "choose" ? say("away") : step.at === "why" ? say("reportWhy") : chat.topic ?? say("who");
  const person = (one: ApiPeopleChat["me"], line?: string) => <span className="waka-people-here" style={{ "--one": colourLight(one.colour).join(" ") } as CSSProperties}>
    <PeopleMark light={colourLight(one.colour)} size={32} /><span>{one.me ? say("me") : nameOf(one)}{line ? <small>{line}</small> : null}</span></span>;
  return <div className="waka-people-more" data-people-more={step.at}>
    <SurfaceHeader locale={locale} back={{ kind: "back", onBack: back }} title={title} titleRef={top} />
    {step.at === "who" ? <>
      <ul className="waka-people-list" aria-label={say("who")}>
        {here.map((one) => <li key={one.id}>{person(one)}</li>)}
        <li>{person(chat.me)}</li>
        <li><span className="waka-people-here"><PeopleMark light={null} size={32} /><span>WAKA<small>{say("wakaReads")}</small></span></span></li>
      </ul>
      <div className="waka-people-ways">
        {two ? nameAsked ? row("name", say(nameAsked.mine ? "nameSaid" : "myName"), onName) : null : row("name", say(chat.me.name ? "myNameOn" : "myName"), onName)}
        {row("mute", say(chat.muted ? "unmute" : "mute"), onMute)}
        {mine ? row("take-back", say("back"), onTakeBack) : null}
        {two && onOthers ? row("others", say("others"), onOthers) : null}
        {chat.mine ? row("new-link", say("newLink"), onNewLink) : null}
        {chat.mine && chat.link ? row("close-link", say("closeLink"), onCloseLink) : null}
        {here.length ? row("away", say("away"), away) : null}
        {row("leave", say("leave"), () => setStep({ at: "leave" }))}
      </div>
    </> : step.at === "leave" ? <>
      <p className="waka-people-rule">{say(two ? "leaveFine" : "leaveFineGroup")}</p>
      <button type="button" className="waka-people-go" data-people-act="leave-now" disabled={busy} onClick={onLeave}>{say("leave")}</button>
    </> : step.at === "away" ? <ul className="waka-people-list">
      {here.map((one) => <li key={one.id}><button type="button" data-people-act="who-away" onClick={() => setStep({ at: "choose", person: one.id })}>{person(one)}</button></li>)}
    </ul> : step.at === "choose" ? <>
      <p className="waka-people-rule">{say("awayFine")}</p>
      <p className="waka-people-rule">{say("reportFine")}</p>
      <div className="waka-people-ways">{row("report", say("report"), () => setStep({ at: "why", person: step.person }))}{row("block", say("block"), () => onBlock(step.person))}</div>
    </> : <PeopleReasons locale={locale} busy={busy} onPick={(reason) => onReport(step.person, reason)} />}
  </div>;
}
