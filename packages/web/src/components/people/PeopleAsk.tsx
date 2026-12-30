/**
 * WHAT WAKA ASKS IN A TALK, in its own bubble (goal `people-you-share-it-with`, slice 3).
 *
 * One at a time, over WAKA. An answer in words is written in the talk's own field, so the
 * bubble holds only the question, and the way to leave it ("just talk"). An answer given
 * stands in it, readable, with the way to take it back, until both have given one: then
 * both are shown together, and that stands in the talk where it was asked.
 *
 * NOTHING HERE SAYS WHO HAS NOT ANSWERED. One's own answer, and what would bring the other's.
 */
import { useState, type CSSProperties } from "react";

import type { ApiPeopleAnswer, ApiPeopleAsk, ApiPeoplePerson } from "../../lib/api/people";
import type { SupportedLocale } from "../../lib/locales";
import { colourLight } from "../../lib/people-colour";
import { peopleSay } from "../../lib/people-words";
import { textLang } from "../../lib/text-lang";
import { BubbleActs } from "../UnderWaka";

export const inWords = (ask: ApiPeopleAsk): boolean => ask.kind === "first" || ask.kind === "small" || ask.kind === "after";
export const nameOf = (person: ApiPeoplePerson): string => person.name ?? person.colour.name;

export function PeopleAnswers({ ask, titled = false, me, people, locale }: { ask: ApiPeopleAsk; /** The page is named by the question: it is not said twice. */ titled?: boolean; me: ApiPeoplePerson; people: readonly ApiPeoplePerson[]; locale: SupportedLocale }): JSX.Element {
  const say = peopleSay(locale), rows = [...(ask.answers ?? []), ...(ask.mine ? [{ by: me.id, value: ask.mine }] : [])];
  return <section className="waka-people-both" aria-label={ask.text}>
    {titled ? null : <p className="waka-people-both-ask">{ask.text}</p>}
    <ul>{rows.map(({ by, value }) => {
      const who = by === me.id ? me : people.find((one) => one.id === by);
      if (!who) return null;
      return <li key={by} style={{ "--one": colourLight(who.colour).join(" ") } as CSSProperties}>
        <span className="waka-people-both-who">{who.me ? say("me") : nameOf(who)}</span>
        <span lang={value.text ? textLang(value.text) : undefined}>{value.text ?? say("hello")}</span>
      </li>;
    })}</ul>
  </section>;
}

/** "Share your names? They show only if you both say yes.": the question, and its rule under it. Two sentences that are one question are two lines. */
const parts = (text: string): [string, string | null] => { const at = /^(.*\?) ([^?]+)$/.exec(text); return at ? [at[1]!, at[2]!] : [text.replace(/([?.]) (?=\S)/g, "$1\n"), null]; };

export function PeopleAsk({ ask, me, group, them, locale, busy, onAnswer, onBack, onAside }: {
  ask: ApiPeopleAsk; me: ApiPeoplePerson["colour"]; group: boolean;
  /** The one other, in a talk of two. */
  them: string; locale: SupportedLocale; busy: boolean;
  onAnswer: (value: ApiPeopleAnswer) => void; onBack: () => void; onAside: () => void;
}): JSX.Element {
  const say = peopleSay(locale), [picked, setPicked] = useState<readonly string[]>([]);
  const act = (name: string, label: string, onClick: () => void, off = false) => <button type="button" className="jar-char-bubble-act" data-people-act={name} disabled={busy || off} onClick={onClick}>{label}</button>;
  const [asks, rule] = parts(ask.text), words = inWords(ask), given = words && ask.mine;
  return <div className="waka-people-says" data-people-ask={ask.kind}>
    <div className="jar-char-bubble-body">
      <p className="jar-char-bubble-reading">{asks}</p>
      {rule ? <span className="waka-intro-fine">{rule}</span> : null}
      {given ? <p className="waka-people-given" style={{ "--one": colourLight(me).join(" ") } as CSSProperties} lang={textLang(ask.mine?.text ?? "")}><span className="waka-people-both-who">{say("me")}</span>{ask.mine?.text ?? say("hello")}</p> : null}
      {words && ask.kind !== "after" ? <span className="waka-intro-fine">{given ? say(group ? "mineFineGroup" : "mineFine", { name: them }) : say(group ? "firstFineGroup" : "firstFine")}</span> : null}
      {ask.meet ? <span className="waka-intro-fine">{ask.meet.place.text}{ask.meet.label ? `, ${ask.meet.label}` : ""}</span> : null}
    </div>
    {/* The bubble is what WAKA says. What is pressed about it stands under it. */}
      {ask.slots ? <span className="waka-people-slots" role="group" aria-label={ask.text}>{ask.slots.map((slot) => <button key={slot.key} type="button" aria-pressed={picked.includes(slot.key)} disabled={busy}
        onClick={() => setPicked((was) => (was.includes(slot.key) ? was.filter((one) => one !== slot.key) : [...was, slot.key]))}>{slot.text}</button>)}</span> : null}
      <div className="waka-under-flow waka-people-do"><BubbleActs>
        {given ? act("answer-back", say("answerBack"), onBack)
          : words ? act("aside", say("justTalk"), onAside)
          : ask.kind === "times" ? <>{act("times", say("timesDone"), () => onAnswer({ slots: [...picked] }), !picked.length)}{act("times-later", say("timesLater"), () => onAnswer({ later: true }))}</>
          : <>{act("yes", say("yes"), () => onAnswer({ yes: true }))}{act("not-yet", say("notYet"), () => onAnswer({ yes: false }))}</>}
      </BubbleActs></div>
  </div>;
}
