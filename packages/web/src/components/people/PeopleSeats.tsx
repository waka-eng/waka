/**
 * WHO SITS HERE, AROUND WAKA. Two: they on the left, I on the right, WAKA between. More:
 * six of us at most, whoever spoke last in this talk; everybody is on "who is here", and
 * nothing says how many are not drawn.
 *
 * A SEAT NEVER MOVES WHILE IT IS LOOKED AT: who sits is decided as the talk opens.
 * Nobody here moves for what somebody writes, or because they write.
 */
import { useState } from "react";

import type { ApiPeopleChat, ApiPeoplePerson } from "../../lib/api/people";
import { colourLight } from "../../lib/people-colour";
import { Companion } from "../Companion";

const OTHERS_SEATED = 5;
/** Drawn beside each other, and sized by how many sit. */
const SIZES = { waka: 72, near: 60, many: 44 };

export function seated(chat: Pick<ApiPeopleChat, "people" | "messages">): ApiPeoplePerson[] {
  const here = chat.people.filter((one) => one.here), spoke = new Map(chat.messages.map((one, at) => [one.by, at]));
  const chosen = new Set([...here].sort((a, b) => (spoke.get(b.id) ?? -1) - (spoke.get(a.id) ?? -1)).slice(0, OTHERS_SEATED).map((one) => one.id));
  return here.filter((one) => chosen.has(one.id));
}

export function PeopleSeats({ chat }: { chat: ApiPeopleChat }): JSX.Element {
  const [sit] = useState(() => seated(chat).map((one) => one.id));
  const others = sit.flatMap((id) => chat.people.find((one) => one.id === id && one.here) ?? []), left = others.slice(0, Math.ceil(others.length / 2)), right = others.slice(left.length);
  const seat = others.length > 2 ? SIZES.many : SIZES.near, waka = SIZES.waka;
  const one = (person: ApiPeoplePerson) => <span key={person.id} className="waka-people-seat" style={{ width: seat, height: seat * 0.84 }}><Companion size={seat} lavender={colourLight(person.colour)} pressable={false} label="" /></span>;
  return <div className="waka-people-seats" aria-hidden="true" data-many={others.length > 2 ? "" : undefined}>
    <span className="waka-people-row-of">{left.map(one)}</span>
    <span className="waka-people-seat waka-people-seat--waka" style={{ width: waka, height: waka * 0.84 }}><Companion size={waka} pressable={false} label="" /></span>
    <span className="waka-people-row-of">{right.map(one)}{one(chat.me)}</span>
  </div>;
}
