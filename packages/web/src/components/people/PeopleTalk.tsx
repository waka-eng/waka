/**
 * ═══ A TALK BETWEEN PEOPLE, AROUND WAKA'S LIGHT (goal `people-you-share-it-with`, slice 3) ═══
 *
 * Words with no box around them, each in its writer's light: mine on the right, theirs
 * on the left, a name over each turn. Side and name carry it alone, so nobody has to tell
 * two colours apart, and a reader hears the name before every message. They rise from
 * WAKA, who sits between, and the page says in every talk, always, that it reads along.
 *
 * WHAT IS NEVER HERE: that somebody is writing, has read, has not answered, is away. No
 * number of anybody or anything.
 *
 * OLDER WORDS ARE QUIETER, NEVER GONE, and only while nobody reads them: scrolled up to,
 * they are as bright as any.
 *
 * THE FIELD IS THE ANSWER while WAKA's question stands unanswered, and says so; "just
 * talk" puts the question away for this visit. A line that was not sent stays in it.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { createPortal } from "react-dom";

import {
  answerPeopleAsk, blockPerson, closePeopleLink, fetchPeopleChat, leavePeopleChat, mutePeopleChat, renewPeopleLink, reportPerson, sayOfPeoplePlan, showMyName, takeAnswerBack, takeMessageBack,
  type ApiPeopleAnswer, type ApiPeopleAsk, type ApiPeopleChat, type ApiPeopleMessage, type ApiPeoplePerson, type ApiPeopleReason,
} from "../../lib/api/people";
import { ApiError } from "../../lib/api/http";
import { dayKey } from "../../lib/archive-days";
import type { SupportedLocale } from "../../lib/locales";
import { colourLight } from "../../lib/people-colour";
import { usePeopleTalk } from "../../lib/people-talk";
import { wordFor } from "../../lib/people-refused";
import { peopleSay, type PeopleWord } from "../../lib/people-words";
import { textLang } from "../../lib/text-lang";
import { typedSince } from "../../lib/typed-since";
import { keepTyped, leftUnanswered, readTyped, useRefusedHere, wordsSeen, wordsWent } from "../../lib/typed-answers";
import { useTyper } from "../../lib/use-typer";
import { dateWords, dayWords } from "../../lib/words";
import { usePageFollowsKeyboard } from "../../lib/use-page-follows-keyboard";
import { ChatBar } from "../ChatBar";
import { DialogSurface } from "../DialogSurface";
import { SettingsWait } from "../SettingsFrame";
import { SurfaceHeader } from "../SurfaceHeader";
import { inWords, nameOf, PeopleAnswers, PeopleAsk } from "./PeopleAsk";
import { PeopleMark } from "./PeopleMark";
import { PeopleMore } from "./PeopleMore";
import { PeopleReasons } from "./PeopleReasons";
import { PeopleSeats } from "./PeopleSeats";
import { PeopleStart, type PeopleMade } from "./PeopleStart";
import "../../styles/people.css";

const MESSAGE_MAX = 500, ANSWER_MAX = 200;
/** How many turns stay at full light while the talk rests at its end. */
const BRIGHT_TURNS = 5;

type Turn = { key: string; at: string; who: ApiPeoplePerson | null; ask?: ApiPeopleAsk; said: ApiPeopleMessage[] };
export function turnsOf(chat: ApiPeopleChat): Turn[] {
  const met = chat.asks.filter((ask) => inWords(ask) && ask.answers?.length).map((ask): Turn => ({ key: ask.id, at: ask.at, who: null, ask, said: [] }));
  const turns: Turn[] = [], due = [...met];
  for (const one of chat.messages) {
    while (due[0] && due[0].at <= one.at) turns.push(due.shift()!);
    const last = turns.at(-1), who = one.by === chat.me.id ? chat.me : chat.people.find((person) => person.id === one.by) ?? null;
    if (last && !last.ask && last.who?.id === who?.id && dayKey(Date.parse(last.at)) === dayKey(Date.parse(one.at))) last.said.push(one);
    else turns.push({ key: one.id, at: one.at, who, said: [one] });
  }
  return [...turns, ...due];
}
/** What WAKA asks now: one thing. Names only once both have said something. */
export function askNow(chat: ApiPeopleChat, aside: ReadonlySet<string>): ApiPeopleAsk | null {
  const open = chat.asks.filter((ask) => !aside.has(ask.id) && !ask.answers?.length && !ask.both && (inWords(ask) ? ask.kind !== "after" || !ask.mine : !ask.mine));
  const both = chat.messages.some((one) => one.by === chat.me.id) && chat.messages.some((one) => one.by !== chat.me.id);
  return open.filter((ask) => ask.kind !== "names" || both).sort((a, b) => Number(a.kind === "names") - Number(b.kind === "names") || b.at.localeCompare(a.at))[0] ?? null;
}
/** Where the talk rests: its end, or the top of where help is, or of the question, when that is taller than the room there is. */
function rest(node: HTMLElement): number {
  const ask = node.querySelector<HTMLElement>(".waka-people-help") ?? node.querySelector<HTMLElement>("[data-people-ask]"), end = node.scrollHeight - node.clientHeight;
  return ask && ask.offsetHeight > node.clientHeight - 20 ? Math.min(end, node.scrollTop + ask.getBoundingClientRect().top - node.getBoundingClientRect().top - 20) : end;
}
/** A link opens apart from WAKA, and tells the page it opens nothing. */
function withLinks(body: string): ReactNode {
  return body.split(/(https?:\/\/[^\s<>"']+)/gi).map((part, at) => (at % 2 ? <a key={at} href={part} target="_blank" rel="noreferrer noopener nofollow ugc">{part}</a> : part));
}

export function PeopleTalk({ id, locale, onClose, onTalk }: { id: string; locale: SupportedLocale; onClose: () => void; /** To another talk, from this one. */ onTalk?: (id: string) => void }): JSX.Element {
  const say = peopleSay(locale), talk = usePeopleTalk(id), { chat } = talk, scope = useTyper(), about = `people:${id}`, alive = useRef(true), refusedHere = useRefusedHere(scope);
  useEffect(() => { alive.current = true; wordsSeen(scope, about); return () => { alive.current = false; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [draft, setDraftNow] = useState(() => readTyped(scope, about)?.text ?? ""), [says, setSays] = useState<string | null>(null), [aside, setAside] = useState<ReadonlySet<string>>(new Set());
  const [more, setMore] = useState(false), [telling, setTelling] = useState(false), [asking, setAsking] = useState<null | "new" | PeopleMade>(null), [pick, setPick] = useState<null | { for: "back" } | { for: "report"; person: string; reason: ApiPeopleReason }>(null), [reading, setReading] = useState(false);
  const page = useRef<HTMLDivElement>(null), scroller = useRef<HTMLDivElement>(null), field = useRef<HTMLTextAreaElement>(null), dots = useRef<HTMLButtonElement>(null), atEnd = useRef(true), up = useRef<number | null>(null), stood = useRef(""), stepUp = useRef<() => boolean>(() => false);
  const setDraft = (text: string) => { setDraftNow(text); keepTyped(scope, about, text ? { text } : null); };
  /* What they typed while the last one was on its way stays. */
  const typed = useRef(draft); typed.current = draft;
  /* The same words pressed again are the same press, also once the page or the app was closed between. */
  const press = useRef<{ id: string; body: string } | null>(null);
  if (!press.current) { const left = readTyped(scope, about); if (left?.as) press.current = { id: left.as, body: left.text.trim() }; }
  const went = (sent: string) => {
    if (alive.current) setDraft(typedSince(typed.current, sent)); else wordsWent(scope, about, sent);
  };
  /* Left before the answer: the bar says it did not go, unless it is in the talk after all, or nothing can be said there any more. */
  const stayed = (sent: string, why: true | string) => { if (alive.current) { if (why !== true && why !== "busy" && !wordFor(why)) refusedHere(about, sent); return; } void leftUnanswered(scope, about, sent, async () => {
    const now = await fetchPeopleChat(id).then((read) => read.chat, (error: unknown) => { if (error instanceof ApiError && [403, 404].includes(error.status)) return null; throw error; }), before = new Set(chat?.messages.map((one) => one.id));
    return !now || now.over || now.messages.some((one) => one.by === now.me.id && one.body === sent && !before.has(one.id)) || now.asks.some((one) => one.mine?.text === sent);
  }); };
  usePageFollowsKeyboard(page);

  const turns = useMemo(() => (chat ? turnsOf(chat) : []), [chat]), ask = chat && !pick ? askNow(chat, aside) : null;
  const answering = Boolean(ask && inWords(ask) && !ask.mine);
  /* AT THE END IT STAYS AT THE END; scrolled up, nothing that comes moves it. */
  const newest = chat?.messages.at(-1)?.id, asked = `${ask?.id}:${Boolean(ask?.mine)}:${turns.length}`;
  useLayoutEffect(() => {
    const node = scroller.current;
    if (!node) return;
    if (up.current !== null) { node.scrollTop += node.scrollHeight - up.current; up.current = null; } else if (atEnd.current) node.scrollTop = rest(node);
  }, [newest, asked, more, says, talk.help, chat?.messages.length]);
  useEffect(() => {
    const node = scroller.current;
    if (!node || typeof ResizeObserver !== "function") return;
    const watch = new ResizeObserver(() => { if (atEnd.current) node.scrollTop = rest(node); });
    watch.observe(node); return () => watch.disconnect();
  }, [chat === null, more]);
  /* The page changing under it (a keyboard, a line that came) is not somebody scrolling. */
  const scrolled = () => {
    const node = scroller.current!, now = `${node.clientHeight}:${node.scrollHeight}`;
    if (atEnd.current && stood.current !== now) { stood.current = now; node.scrollTop = rest(node); return; }
    stood.current = now; atEnd.current = node.scrollHeight - node.scrollTop - node.clientHeight < 32 || Math.abs(rest(node) - node.scrollTop) < 4; setReading(!atEnd.current);
  };

  const did = useCallback((done: true | string, well?: PeopleWord): boolean => { if (done === "busy") return false; setSays(done === true ? (well ? say(well) : null) : say(wordFor(done) ?? "notSent")); return done === true; }, [say]);
  const answer = async (value: ApiPeopleAnswer) => {
    if (!ask) return;
    const said = await talk.act(() => answerPeopleAsk(id, ask.id, value)), done = did(said, value.yes ? "saidOnce" : value.slots ? "timesOnce" : ask.kind === "after" ? "afterOnce" : undefined);
    if (value.text) { if (done) went(value.text); else stayed(value.text, said); }
  };
  const send = async () => {
    const body = draft.trim();
    if (!body || talk.busy) return;
    atEnd.current = true; refusedHere(about, null);
    if (answering) await answer({ text: body }); else {
      if (press.current?.body !== body) press.current = { id: crypto.randomUUID(), body };
      keepTyped(scope, about, { text: draft, as: press.current.id });
      const said = await talk.send(press.current); if (did(said)) { press.current = null; went(body); } else stayed(body, said);
    }
    field.current?.focus({ preventScroll: true });
  };
  const chosen = async (message: string | null) => {
    if (!pick) return;
    if (pick.for === "back") { if (message && did(await talk.act(() => takeMessageBack(id, message)), "backDone")) setPick(null); return; }
    const done = await talk.act(() => reportPerson(id, pick.person, pick.reason, message));
    setPick(null); wentAway(done, "reported");
  };
  const newLink = async () => {
    let token = "";
    const done = await talk.act(async () => { token = (await renewPeopleLink(id)).link.token; return { ok: true }; });
    if (done === "too_many_today") { setMore(false); setSays(say("tooManyLinks")); } else { if (done !== true) setMore(false); if (did(done)) setAsking({ id, topic: chat!.topic ?? "", colour: chat!.me.colour, token }); }
  };
  /** Apart now. Between two the talk is over, and says so itself. */
  const wentAway = (done: true | string, well: PeopleWord) => { setMore(false); did(done, well); talk.read(); };

  const two = chat?.kind === "two", them = chat?.people[0], name = chat ? two ? them ? nameOf(them) : "" : chat.topic ?? "" : "";
  const names = chat?.asks.find((one) => one.kind === "names") ?? null;
  const leaveMore = () => { setMore(false); requestAnimationFrame(() => dots.current?.focus({ preventScroll: true })); };
  const back = telling ? () => setTelling(false) : pick ? () => setPick(null) : more ? () => { if (!stepUp.current()) leaveMore(); } : onClose;

  /** The other left first: what they said can still be told, for a week. */
  const reportOver = async (reason: ApiPeopleReason) => {
    const done = await talk.act(() => reportPerson(id, chat!.people[0]?.id ?? id, reason, null));
    if (done === true || done === "too_many_today") { setTelling(false); wentAway(done, "reported"); } else did(done);
  };
  const over = talk.state === "gone" || chat?.over === true;
  useEffect(() => { if (over) refusedHere(about, null); }, [over]); // eslint-disable-line react-hooks/exhaustive-deps

  let inside: ReactNode;
  if (!chat && talk.state !== "gone") inside = <><SurfaceHeader locale={locale} back={{ kind: "close", onBack: onClose }} srTitle={say("message")} />
    {talk.state === "unread" ? <p className="waka-account-failed waka-people-alone" role="alert">{say("notReached")}</p> : <SettingsWait words={say("message")} />}</>;
  else if (!chat || over) inside = telling && chat ? <><SurfaceHeader locale={locale} back={{ kind: "back", onBack: () => setTelling(false) }} title={say("reportWhy")} />
    <div className="waka-people waka-people-more"><p className="waka-people-rule">{say("reportOverFine")}</p>
      {says ? <p className="waka-account-failed" role="alert">{says}</p> : null}
      <PeopleReasons locale={locale} busy={talk.busy} onPick={(reason) => void reportOver(reason)} /></div></>
    : <><SurfaceHeader locale={locale} back={{ kind: "close", onBack: onClose }} srTitle={say("over")} />
    <div className="waka-people waka-people-alone">{talk.help ? <p className="waka-people-help" role="alert">{talk.help}</p> : null}
      {says && says !== say("over") ? <p className="waka-people-rule" role="status">{says}</p> : null}
      <p className="waka-people-over-says">{say("over")}</p><p className="waka-people-fine">{say("overFine")}</p>
      {chat?.over && talk.state !== "gone" ? <span className="waka-people-over-acts">
        {chat.canTell ? <button type="button" className="waka-people-row" data-people-act="report-over" disabled={talk.busy} onClick={() => { setSays(null); setTelling(true); }}>{say("report")}</button> : null}
        <button type="button" className="waka-people-row" data-people-act="take-off" disabled={talk.busy} onClick={() => void talk.act(() => leavePeopleChat(id)).then((done) => { if (did(done)) { refusedHere(about, null); onClose(); } })}>{say("overTake")}</button></span> : null}</div></>;
  else if (more) inside = <PeopleMore chat={chat} locale={locale} busy={talk.busy} nameAsked={two && names ? { mine: names.mine?.yes === true } : null} onBack={leaveMore} stepUp={stepUp} onOthers={onTalk ? () => setAsking("new") : undefined} onNewLink={() => void newLink()}
    onCloseLink={() => void talk.act(async () => { await closePeopleLink(id); return { ok: true }; }).then((done) => { setMore(false); did(done, "linkOff"); talk.read(); })}
    onName={() => void talk.act(() => (two && names ? names.mine?.yes ? takeAnswerBack(id, names.id) : answerPeopleAsk(id, names.id, { yes: true }) : showMyName(id, !chat.me.name))).then((done) => did(done))}
    onMute={() => void talk.act(() => mutePeopleChat(id, !chat.muted)).then((done) => did(done))}
    onTakeBack={() => { setMore(false); setSays(null); setPick({ for: "back" }); }}
    onLeave={() => void talk.act(() => leavePeopleChat(id)).then((done) => { if (did(done)) { refusedHere(about, null); onClose(); } })}
    onBlock={(person) => void talk.act(() => blockPerson(id, person)).then((done) => wentAway(done, "blocked"))}
    onReport={(person, reason) => { setMore(false); setSays(null); setPick({ for: "report", person, reason }); }} />;
  else {
    const bright = turns.length - BRIGHT_TURNS, days = new Set(turns.map((turn) => dayKey(Date.parse(turn.at)))).size > 1;
    const mayPick = (one: ApiPeopleMessage) => pick && (pick.for === "back" ? one.by === chat.me.id : two ? one.by !== chat.me.id : one.by === pick.person);
    /* Nearest the field; beside where help is it scrolls with it, so very large words leave help the room. */
    const why = says && !pick ? <p className="waka-people-status" role="status">{says}</p> : null;
    inside = <>
      <header className="waka-people-head">
        <div><h2 style={two && them ? { color: `rgb(${colourLight(them.colour).join(" ")})` } : undefined}>{name}</h2><p>{say("wakaHere")}</p></div>
        <button ref={dots} type="button" className="waka-people-dots" data-people-act="more" disabled={Boolean(pick)} onClick={() => { setSays(null); setMore(true); }}>{say("more")}</button>
      </header>
      {chat.plan?.state === "set" ? <Plan plan={chat.plan} locale={locale} busy={talk.busy} onSay={(what) => void talk.act(() => sayOfPeoplePlan(id, chat.plan!.id, what)).then((done) => did(done))} /> : null}
      <div ref={scroller} className="waka-people-said" data-reading={reading || pick ? "" : undefined} role="log" aria-label={name} tabIndex={0} onScroll={scrolled}>
        {chat.older ? <button type="button" className="waka-people-row" data-people-act="older" onClick={() => { up.current = scroller.current?.scrollHeight ?? null; void talk.older().catch(() => { up.current = null; setSays(say("notReached")); }); }}>{say("older")}</button> : null}
        {turns.map((turn, at) => <div key={turn.key} data-old={at < bright ? "" : undefined}>
          {days && (at === 0 || dayKey(Date.parse(turns[at - 1]!.at)) !== dayKey(Date.parse(turn.at))) ? <p className="waka-people-day">{dayWords(Date.parse(turn.at), locale)}</p> : null}
          {turn.ask ? <PeopleAnswers ask={turn.ask} titled={chat.topic === turn.ask.text} me={chat.me} people={chat.people} locale={locale} /> : <Said turn={turn} locale={locale} pick={mayPick} busy={talk.busy} onPick={(message) => void chosen(message)} />}
        </div>)}
        {ask ? <PeopleAsk key={ask.id} ask={ask} me={chat.me.colour} group={!two} them={name} locale={locale} busy={talk.busy} onAnswer={(value) => void answer(value)}
          onBack={() => void talk.act(() => takeAnswerBack(id, ask.id)).then((done) => { if (did(done) && ask.mine?.text && !draft) setDraft(ask.mine.text); })} onAside={() => setAside(new Set([...aside, ask.id]))} /> : null}
        {talk.help ? <p className="waka-people-help waka-people-help--in" role="alert">{talk.help}</p> : null}
        {talk.help ? why : null}
      </div>
      {talk.help ? null : why}
      <PeopleSeats chat={chat} />
      <footer className="waka-people-foot">{pick ? <div className="waka-people-picking">
        <p role="status">{say(pick.for === "back" ? "backPick" : "reportPick")}{pick.for === "back" ? <small>{say("backFine")}</small> : null}</p>
        {says ? <p className="waka-account-failed" role="alert">{says}</p> : null}
        {pick.for === "report" ? <button type="button" className="waka-people-row" data-people-act="report-none" disabled={talk.busy} onClick={() => void chosen(null)}>{say("reportNone")}</button> : null}
        <button type="button" className="waka-people-row" data-people-act="unpick" onClick={() => setPick(null)}>{say("cancel")}</button>
      </div> : <ChatBar locale={locale} onBack={onClose} action={<button type="button" className="chat-send chat-pebble waka-note-bar-action" data-people-act="send"
          disabled={talk.busy || !draft.trim()} data-ready={draft.trim() ? "1" : undefined} onMouseDown={(event) => event.preventDefault() /* the keyboard stays, and the button under the finger with it */} onClick={() => void send()}>{say("send")}</button>}>
        <label className="chat-input-label"><span>{answering ? ask!.text : say("message")}</span><textarea ref={field} rows={1} dir="auto" lang={textLang(draft)} value={draft} maxLength={answering ? ANSWER_MAX : MESSAGE_MAX} placeholder={say(answering ? "answerHint" : "message")}
          onChange={(event) => { setDraft(event.target.value); setSays(null); }}
          onPaste={(event) => { if (event.clipboardData.files.length && !event.clipboardData.getData("text")) { event.preventDefault(); setSays(say("noPhoto")); } }}
          onDrop={(event) => { if (event.dataTransfer.files.length) { event.preventDefault(); setSays(say("noPhoto")); } }}
          onKeyDown={(event) => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing && window.matchMedia("(hover: hover) and (pointer: fine)").matches) { event.preventDefault(); void send(); } }} /></label>
      </ChatBar>}</footer>
    </>;
  }
  return createPortal(<div className="waka-page waka-people-over">
    <DialogSurface ref={page} className="waka-people-talk" focusFirst={false} escapeLeavesAsModal={false} aria-label={name || say("message")} onClose={back} data-jar-chrome="1" data-jar-interactive="1" data-people-talk={chat?.kind ?? ""}>{inside}</DialogSurface>
    {asking ? <PeopleStart locale={locale} made={asking === "new" ? null : asking} onClose={() => setAsking(null)} onMade={(made) => { setAsking(null); setMore(false); if (made === id) talk.read(); else onTalk?.(made); }} /> : null}
  </div>, document.body);
}

function Said({ turn, locale, pick, busy, onPick }: { turn: Turn; locale: SupportedLocale; pick: (one: ApiPeopleMessage) => boolean | null; busy: boolean; onPick: (message: string) => void }): JSX.Element {
  const say = peopleSay(locale), { who } = turn, light = who ? colourLight(who.colour) : null, name = who?.me ? say("me") : who ? nameOf(who) : say("left");
  return <section className="waka-people-turn" data-mine={who?.me ? "" : undefined} style={light ? { "--one": light.join(" ") } as CSSProperties : undefined}>
    <p className="waka-people-by" aria-hidden="true">{who?.me ? null : <PeopleMark light={light} />}{name}</p>
    {turn.said.map((one) => {
      const words = <><span className="sr-only">{name}: </span>{withLinks(one.body)}</>;
      return pick(one) ? <button key={one.id} type="button" className="waka-people-word" data-people-pick={one.id} disabled={busy} lang={textLang(one.body)} onClick={() => onPick(one.id)}><span className="sr-only">{name}: </span>{one.body}</button>
        : <p key={one.id} className="waka-people-word" lang={textLang(one.body)}>{words}</p>;
    })}
  </section>;
}

/** When on one line and where under it. A time they picked has its weekday in it already, so only the date goes before it. */
function Plan({ plan, locale, busy, onSay }: { plan: NonNullable<ApiPeopleChat["plan"]>; locale: SupportedLocale; busy: boolean; onSay: (what: "met" | "cannot") => void }): JSX.Element {
  const say = peopleSay(locale), at = plan.day ? Date.parse(`${plan.day}T12:00:00`) : plan.at ? Date.parse(plan.at) : null, where = [plan.place.text === plan.slot?.text ? null : plan.place.text, plan.label].filter(Boolean).join(", ");
  const day = at === null ? null : plan.slot ? dateWords(at, Date.now(), locale) : dayWords(at, locale);
  return <div className="waka-people-plan" data-people-plan><p>{[day, plan.slot?.text].filter(Boolean).join(locale === "ko-KR" ? " " : ", ")}{where ? <small>{where}</small> : null}</p>
    <span><button type="button" className="waka-people-row" data-people-act="met" disabled={busy} onClick={() => onSay("met")}>{say("planMet")}</button><button type="button" className="waka-people-row" data-people-act="cannot" disabled={busy} onClick={() => onSay("cannot")}>{say("planCannot")}</button></span></div>;
}
