/**
 * ASKING FRIENDS SOMETHING, AND THE LINK THAT BRINGS THEM (goal `people-you-share-it-with`:
 * "a way to share group chat link to let others join"). One line is all there is to write,
 * and it is what the group is about, what the link asks, and the way in. Somebody with
 * nothing to ask has WAKA pick one.
 *
 * THE LINK IS SAID ONCE. The server keeps a hash of it, so it is here until this page is
 * left; a new one ends the one before.
 */
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { beginPeopleGroup, fetchPeople, type ApiPeopleColour } from "../../lib/api/people";
import type { SupportedLocale } from "../../lib/locales";
import { refusedAs } from "../../lib/people-refused";
import { peopleSay } from "../../lib/people-words";
import { publicWebOrigin } from "../../lib/public-origins";
import { textLang } from "../../lib/text-lang";
import { keepTyped, leftUnanswered, readTyped, wordsSeen, wordsWent } from "../../lib/typed-answers";
import { useTyper } from "../../lib/use-typer";
import { usePageFollowsKeyboard } from "../../lib/use-page-follows-keyboard";
import { ChatBar } from "../ChatBar";
import { DialogSurface } from "../DialogSurface";
import { SurfaceHeader } from "../SurfaceHeader";
import { PeopleAround, PeopleSeenAs } from "./PeopleAround";
import "../../styles/people.css";

const TOPIC_MAX = 60;
const PICKS = ["pick1", "pick2", "pick3", "pick4", "pick5", "pick6"] as const;
/** A group and the link into it, just made. */
export interface PeopleMade { id: string; topic: string; colour: ApiPeopleColour; token: string }

export function PeopleStart({ locale, made: given = null, onClose, onMade }: { locale: SupportedLocale; made?: PeopleMade | null; onClose: () => void; /** The page is left with a group there: its talk is next. */ onMade: (id: string) => void }): JSX.Element {
  const say = peopleSay(locale), page = useRef<HTMLDivElement>(null), field = useRef<HTMLTextAreaElement>(null), alive = useRef(true), picked = useRef(Math.floor(Math.random() * PICKS.length));
  const scope = useTyper();
  const [draft, setDraftNow] = useState(() => (given ? "" : readTyped(scope, "peopleStart")?.text ?? "")), [as, setAs] = useState<"colour" | "name">("colour"), [busy, setBusy] = useState(false), [made, setMade] = useState(given);
  const [says, setSays] = useState<string | null>(null), [help, setHelp] = useState<string | null>(null);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { if (!given) wordsSeen(scope, "peopleStart"); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const setDraft = (text: string) => { setDraftNow(text); keepTyped(scope, "peopleStart", { text }); };
  usePageFollowsKeyboard(page);
  const leave = () => (made ? onMade(made.id) : onClose());

  const begin = async () => {
    const topic = draft.trim();
    if (!topic || busy) return;
    setBusy(true); setSays(null); setHelp(null);
    try {
      const done = await beginPeopleGroup(topic, as);
      wordsWent(scope, "peopleStart", topic);
      if (alive.current) { setHelp(done.help ?? null); setMade({ id: done.chat.id, topic: done.chat.topic ?? topic, colour: done.chat.me.colour, token: done.link.token }); }
    } catch (error) {
      const refused = refusedAs(error);
      if (!alive.current) void leftUnanswered(scope, "peopleStart", topic, async () => { const now = await fetchPeople(); return !("stopped" in now) && now.chats.some((one) => one.topic === topic); });
      if (alive.current) { setSays(say(refused.word === "tooMany" ? "tooManyLinks" : refused.word ?? "notSent")); setHelp(refused.help); }
    } finally { if (alive.current) setBusy(false); }
  };
  /* Called in the press itself: a phone hands nothing over later. */
  const send = () => {
    const url = `${publicWebOrigin()}/sit#${made!.token}`, copy = () => { try { navigator.clipboard.writeText(`${made!.topic}\n${url}`).then(() => setSays(say("linkCopied")), () => setSays(url)); } catch { setSays(url); } };
    if (typeof navigator.share !== "function") copy();
    else navigator.share({ text: made!.topic, url }).then(() => setSays(null), (error: unknown) => { if ((error as Error)?.name !== "AbortError") copy(); });
  };
  const pick = () => { setDraft(say(PICKS[picked.current++ % PICKS.length]!)); setSays(null); field.current?.focus({ preventScroll: true }); };

  const near = <>{help ? <p className="waka-people-help" role="alert">{help}</p> : null}{says ? <p className="waka-people-status" role="status">{says}</p> : null}</>;
  return createPortal(<div className="waka-page waka-people-over">
    <DialogSurface ref={page} className="waka-people-talk" focusFirst={false} escapeLeavesAsModal={false} aria-label={say("start")} onClose={leave} data-jar-chrome="1" data-jar-interactive="1" data-people-start={made ? "made" : "ask"}>
      {made ? <>
        <SurfaceHeader locale={locale} back={{ kind: "back", onBack: leave }} srTitle={say("start")} />
        <PeopleAround label={say("myQuestion")} words={made.topic} guest={made.colour} fine={say("linkFine")}
          hand={<button type="button" className="waka-people-hand" data-people-act="send-link" onClick={send}><span>{say("sendLink")}</span></button>}>{near}</PeopleAround>
      </> : <>
        <PeopleAround words={say("startAsk")} fine={say("startFine")}
          hand={<button type="button" className="waka-people-hand" data-people-act="pick-one" onClick={pick}><span>{say("pickOne")}</span></button>}>{near}</PeopleAround>
        <footer className="waka-people-foot">
          <PeopleSeenAs as={as} colour={null} locale={locale} onChange={setAs} />
          <ChatBar locale={locale} onBack={onClose} action={<button type="button" className="chat-send chat-pebble waka-note-bar-action" data-people-act="begin" disabled={busy || !draft.trim()} data-ready={draft.trim() ? "1" : undefined} onMouseDown={(event) => event.preventDefault()} onClick={() => void begin()}>{say("startNext")}</button>}>
            <label className="chat-input-label"><span>{say("startAsk")}</span><textarea ref={field} rows={1} dir="auto" lang={textLang(draft)} value={draft} maxLength={TOPIC_MAX} placeholder={say("answerHint")} onChange={(event) => { setDraft(event.target.value); setSays(null); }} /></label>
          </ChatBar>
        </footer>
      </>}
    </DialogSurface>
  </div>, document.body);
}
