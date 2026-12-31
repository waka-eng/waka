/**
 * TALKS WITH PEOPLE, over the ones with WAKA alone, on the same page of chats. A row is
 * who, in their light, and the last words. One with something new in it is lit; nothing
 * says how much. Asked for only when this page opens, and only while finding people is on.
 */
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";

import { useAgainByItself } from "../../lib/again-by-itself";
import { fetchPeople, type ApiPeopleChatRow } from "../../lib/api/people";
import type { SupportedLocale } from "../../lib/locales";
import { colourLight } from "../../lib/people-colour";
import { peopleSay } from "../../lib/people-words";
import { textLang } from "../../lib/text-lang";
import { readTyped } from "../../lib/typed-answers";
import { useTyper } from "../../lib/use-typer";
import { HomeActionIcon } from "../HomeActionIcon";
import { nameOf } from "./PeopleAsk";
import { PeopleMark } from "./PeopleMark";
import { PeopleStart } from "./PeopleStart";
import "../../styles/people.css";

export function PeopleList({ locale, open, onTalk }: { locale: SupportedLocale; /** The talk open over this page: read again once it is closed. */ open: string | null; onTalk: (id: string) => void }): JSX.Element | null {
  const say = peopleSay(locale), scope = useTyper(), [rows, setRows] = useState<ApiPeopleChatRow[]>([]), [here, setHere] = useState(false), [starting, setStarting] = useState(() => /* The bar led here: what they asked did not go. */ Boolean(readTyped(scope, "peopleStart")?.unsent)), [unread, setUnread] = useState(false), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const load = useCallback(() => fetchPeople().then((now) => { if (alive.current) { setUnread(false); setHere(!("stopped" in now)); setRows("stopped" in now ? [] : now.chats); } }, () => { if (alive.current) setUnread(true); }), []);
  useEffect(() => { if (!open) void load(); }, [open, load]);
  useAgainByItself(unread, load);
  if (!here) return null;
  return <section className="waka-people-talks" aria-label={say("withPeople")}>
    <h3>{say("withPeople")}</h3>
    <ul>{rows.map((row) => {
      const first = row.people[0], light = first && row.kind === "two" ? colourLight(first.colour) : null;
      const by = row.last?.by ? row.people.find((one) => one.id === row.last!.by) : null;
      return <li key={row.id}><button type="button" className="waka-people-talk-row" data-people-chat={row.id} data-new={row.unread ? "" : undefined} style={light ? { "--one": light.join(" ") } as CSSProperties : undefined} onClick={() => onTalk(row.id)}>
        <span className="waka-people-faces" aria-hidden="true">{(row.kind === "two" ? row.people.slice(0, 1) : row.people.slice(0, 3)).map((one) => <PeopleMark key={one.id} light={colourLight(one.colour)} size={row.kind === "two" ? 28 : 16} />)}</span>
        <span className="waka-people-talk-says"><strong>{row.kind === "two" && first ? nameOf(first) : row.topic ?? say("withPeople")}{row.unread ? <span className="sr-only">, {say("fresh")}</span> : null}</strong>
          <span lang={row.last ? textLang(row.last.text) : undefined}>{row.over ? say("over") : row.last ? `${row.kind === "group" && by ? `${nameOf(by)}: ` : ""}${row.last.text}` : say("sitNow")}</span></span>
      </button></li>;
    })}
      <li><button type="button" className="waka-people-talk-row" data-people-act="start" onClick={() => setStarting(true)}>
        <span className="waka-people-faces" aria-hidden="true"><HomeActionIcon kind="link" /></span><span className="waka-people-talk-says">{say("start")}</span></button></li>
    </ul>
    {starting ? <PeopleStart locale={locale} onClose={() => setStarting(false)} onMade={(id) => { setStarting(false); onTalk(id); }} /> : null}
  </section>;
}
