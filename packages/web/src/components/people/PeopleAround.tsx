/**
 * WAKA SAYS ONE THING, AND WHAT IS DONE ABOUT IT STANDS AROUND WAKA (goal
 * `people-you-share-it-with`, the group's link). Asking friends something and being asked
 * are the same page: the question in the bubble, whoever asks beside WAKA, one press at
 * WAKA's hand. The bubble holds a label and words; nothing in it is pressed.
 */
import type { ReactNode } from "react";

import type { ApiPeopleColour } from "../../lib/api/people";
import type { SupportedLocale } from "../../lib/locales";
import { colourLight } from "../../lib/people-colour";
import { peopleSay } from "../../lib/people-words";
import { textLang } from "../../lib/text-lang";
import { Companion } from "../Companion";
import { PeopleMark } from "./PeopleMark";

const SIZES = { waka: 104, guest: 60 };

export function PeopleAround({ label, words, guest = null, hand, fine, children }: { label?: string; words: string; /** Whose question it is. */ guest?: ApiPeopleColour | null; hand?: ReactNode; fine: string; children?: ReactNode }): JSX.Element {
  const body = (size: number, light?: [number, number, number]) => <span className="waka-people-seat" style={{ width: size, height: size * 0.84 }}><Companion size={size} {...(light ? { lavender: light } : {})} pressable={false} label="" /></span>;
  return <div className="waka-people-around">
    <div className="waka-people-says"><div className="jar-char-bubble-body">
      {label ? <span className="waka-intro-fine">{label}</span> : null}
      <h1 className="jar-char-bubble-reading" lang={textLang(words)}>{words}</h1>
    </div></div>
    <div className="waka-people-by-waka">
      <span aria-hidden="true">{guest ? body(SIZES.guest, colourLight(guest)) : null}</span><span aria-hidden="true">{body(SIZES.waka)}</span><span>{hand}</span>
    </div>
    <p className="waka-people-fine">{fine}</p>
    {children}
  </div>;
}

/** In a colour or by name, as they choose, before anybody sees them. `colour`: the one they will have, once that is known. */
export function PeopleSeenAs({ as, colour, locale, onChange }: { as: "colour" | "name"; colour: ApiPeopleColour | null; locale: SupportedLocale; onChange: (as: "colour" | "name") => void }): JSX.Element {
  const say = peopleSay(locale), light = as === "colour" && colour ? colourLight(colour) : null;
  return <p className="waka-people-seen-as" style={light ? { color: `rgb(${light.join(" ")})` } : undefined}>
    {light ? <PeopleMark light={light} size={28} /> : null}<span role="status">{as === "name" ? say("inName") : colour ? say("inColour", { colour: colour.name }) : say("inSomeColour")}</span>
    <button type="button" className="waka-people-row" data-people-act="seen-as" onClick={() => onChange(as === "name" ? "colour" : "name")}>{say(as === "name" ? "useColour" : "useName")}</button>
  </p>;
}
