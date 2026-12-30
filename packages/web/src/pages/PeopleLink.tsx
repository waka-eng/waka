/**
 * `/sit#<token>`: a friend's link into a group (goal `people-you-share-it-with`). It asks
 * one thing, and answering it is coming in. Signed out it says the question and who asks,
 * then signs them in and brings them back here.
 *
 * THE TOKEN STAYS BEHIND THE `#`, so no server, log or preview of the address holds it. It
 * waits in this tab alone while they sign in, and goes once they are in.
 *
 * WHAT IS TRUE BEFORE THE PRESS IS SAID BEFORE IT: that WAKA is there and reads, that it is
 * for 18 and over, and how they will be seen. With `WAKA_PEOPLE` off the server knows no
 * link, and this page says it does not open.
 */
import { useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import { ChatBar } from "../components/ChatBar";
import { Door } from "../components/Door";
import { HomeActionIcon } from "../components/HomeActionIcon";
import { OpenElsewhere } from "../components/OpenElsewhere";
import { PeopleAround, PeopleSeenAs } from "../components/people/PeopleAround";
import { PeopleTalk } from "../components/people/PeopleTalk";
import { mayGoYet, useAgainByItself } from "../lib/again-by-itself";
import { ApiError } from "../lib/api/http";
import { joinPeopleLink, openPeopleLink, type ApiPeopleLink } from "../lib/api/people";
import { useAuth } from "../lib/auth-context";
import { readStoredLocale, t } from "../lib/i18n";
import { insideAnApp, opensABrowser } from "../lib/in-app-browser";
import { refusedAs } from "../lib/people-refused";
import { peopleSay } from "../lib/people-words";
import { textLang } from "../lib/text-lang";
import { usePageFollowsKeyboard } from "../lib/use-page-follows-keyboard";
/* Home brings these for its own bar; this page is reached without it. */
import "../styles/chat.css";
import "../styles/people.css";

const HELD = "waka:sit", ANSWER_MAX = 200;
const hold = (token: string | null) => { try { if (token) sessionStorage.setItem(HELD, token); else sessionStorage.removeItem(HELD); } catch { /* the address still has it */ } };
const held = () => { try { return sessionStorage.getItem(HELD) ?? ""; } catch { return ""; } };

type State = { kind: "loading" } | { kind: "lost" } | { kind: "closed" } | { kind: "unread" } | { kind: "stopped"; text: string } | { kind: "asked"; link: ApiPeopleLink } | { kind: "in"; chat: string };

export default function PeopleLink(): JSX.Element {
  const { isAuthenticated, profile } = useAuth(), { hash } = useLocation(), navigate = useNavigate();
  const locale = profile?.preferredLocale ?? readStoredLocale(), say = peopleSay(locale), lang = locale === "ko-KR" ? "ko" : "en";
  const token = hash.slice(1) || held(), [state, setState] = useState<State>({ kind: "loading" }), [attempt, setAttempt] = useState(0);
  const [draft, setDraft] = useState(""), [as, setAs] = useState<"colour" | "name">("colour"), [busy, setBusy] = useState(false), [says, setSays] = useState<string | null>(null), [help, setHelp] = useState<string | null>(null);
  const page = useRef<HTMLElement>(null);
  usePageFollowsKeyboard(page);

  useEffect(() => {
    let on = true;
    if (!token) { setState({ kind: "lost" }); return; }
    hold(token);
    openPeopleLink(token).then(({ link }) => { if (on) setState(link.chatId ? { kind: "in", chat: link.chatId } : { kind: "asked", link }); }, (error: unknown) => {
      if (on) setState(error instanceof ApiError && error.code === "stopped" ? { kind: "stopped", text: error.message } : mayGoYet(error) ? { kind: "unread" } : { kind: "closed" });
    });
    return () => { on = false; };
  }, [token, isAuthenticated, attempt]);
  const again = () => setAttempt((n) => n + 1);
  useAgainByItself(state.kind === "unread", again);
  useEffect(() => { if (state.kind === "in") hold(null); }, [state.kind]);

  const join = async () => {
    const answer = draft.trim();
    if (!answer || busy) return;
    setBusy(true); setSays(null); setHelp(null);
    try { setState({ kind: "in", chat: (await joinPeopleLink(token, as, answer)).chat.id }); }
    catch (error) {
      const refused = refusedAs(error);
      if (error instanceof ApiError && error.code === "link_closed") setState({ kind: "closed" });
      else { setSays(say(refused.word ?? "notSent")); setHelp(refused.help); }
    } finally { setBusy(false); }
  };

  const home = <Link to="/" className="onb-peb onb-peb--lit" data-act="continue" onClick={() => hold(null)}>{t(locale, "cohortJoinContinue")}</Link>;
  if (state.kind === "loading") return <Door lang={lang} above={<p className="sr-only" role="status">{t(locale, "cohortJoinLoading")}</p>} />;
  /* They signed in in another browser than the one the link was opened in. */
  if (state.kind === "lost") return <Door lang={lang} say={{ key: "lost", line: say("linkLost") }} act={home} />;
  if (state.kind === "closed") return <Door lang={lang} say={{ key: "closed", line: say("linkClosed"), note: say("linkClosedFine") }} act={home} />;
  if (state.kind === "stopped") return <Door lang={lang} say={{ key: "stopped", line: state.text }} act={home} />;
  if (state.kind === "unread") return <Door lang={lang} say={{ key: "unread", line: t(locale, "notReached") }} act={<button type="button" className="onb-peb onb-peb--lit" data-act="again" onClick={again}>{t(locale, "worldRetry")}</button>} />;
  if (state.kind === "in") return <PeopleTalk key={state.chat} id={state.chat} locale={locale} onClose={() => navigate("/", { replace: true })} onTalk={(chat) => setState({ kind: "in", chat })} />;

  const { link } = state, words = link.topic ?? "", asks = say("asksYou", { name: link.by.name ?? link.by.colour.name });
  if (!isAuthenticated) {
    const back = `/sit#${token}`, browser = opensABrowser();
    /* Sign-in is told where they were going and never the token: Google's and Apple's ways send that
       address to the server. It waits in this tab. */
    const signUp = <Link to="/login?signup=1&returnTo=%2Fsit" state={{ from: "/sit", ...(browser ? { emailChosen: true } : {}) }} className={browser ? "onb-quiet" : "onb-peb onb-peb--lit"} data-act="sign-up">{browser ? t(locale, "entryUseEmail") : say("comeIn")}</Link>;
    return <Door lang={lang} say={{ key: "asked", line: words, lineLang: textLang(words), note: `${asks}. ${say("linkRule")}`, titleId: "link-title" }}
      above={browser ? null : insideAnApp() ? <OpenElsewhere locale={locale} path={back} /> : null} act={browser ? <OpenElsewhere locale={locale} main path={back} /> : signUp}
      quiet={browser ? signUp : <Link to="/login?returnTo=%2Fsit" state={{ from: "/sit" }} className="onb-quiet" data-act="sign-in">{t(locale, "cohortJoinSignIn")}</Link>} />;
  }
  return <main ref={page} className="waka-page waka-people-over" lang={lang}><div className="waka-people-talk" data-people-link>
    <PeopleAround label={asks} words={words} guest={link.by.colour} fine={say("linkRule")}>
      {help ? <p className="waka-people-help" role="alert">{help}</p> : null}{says ? <p className="waka-people-status" role="status">{says}</p> : null}
    </PeopleAround>
    <footer className="waka-people-foot">
      <PeopleSeenAs as={as} colour={link.as} locale={locale} onChange={setAs} />
      <ChatBar locale={locale} onBack={() => { hold(null); navigate("/", { replace: true }); }} action={<button type="button" className="chat-send chat-pebble waka-note-bar-action" data-people-act="join" aria-label={say("comeIn")} title={say("comeIn")} disabled={busy || !draft.trim()} data-ready={draft.trim() ? "1" : undefined} onMouseDown={(event) => event.preventDefault()} onClick={() => void join()}><HomeActionIcon kind="send" /></button>}>
        <label className="chat-input-label"><span>{words}</span><textarea rows={1} dir="auto" lang={textLang(draft)} value={draft} maxLength={ANSWER_MAX} placeholder={say("answerIn")} onChange={(event) => { setDraft(event.target.value); setSays(null); }} /></label>
      </ChatBar>
    </footer>
  </div></main>;
}
