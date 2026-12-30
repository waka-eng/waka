/**
 * WHAT GOES ON MY CARD (docs/goals/waka-as-a-card.md).
 *
 * Nothing stands on it that they did not press or write, and none is lit for them. Their own
 * lines are the same rows the decorated picture offers (`ChooseLine`), under the same second net.
 *
 * NOTHING SAYS WHICH THEY PRESSED: the rows are asked for in the list's own order whatever is
 * pressed, a row shows no photo here because its address would be asked for, and the card
 * is this device's (`waka-card.test`). Writing one may ask for a file or two of the typeface
 * the page had not used, as the film's last scene does (`SeasonFilm`).
 *
 * CHANGING IT OPENS ON THE CARD'S OWN LINES. Every other line stands behind one more row, because
 * somebody else may still be holding the phone: a press or two must not lay them all out.
 *
 * WHERE 끝 COMES BACK TO holds the card's own lines and nothing else, and it is the
 * page behind the card while somebody has the phone. From there Back stays too, until "<" is pressed.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Navigate, useNavigate } from "react-router-dom";

import { BackChevron } from "../components/BackChevron";
import { LoadingHome } from "../components/LoadingHome";
import { ChooseLine } from "../components/PhraseChoose";
import { useNativeBack } from "../components/SurfaceHeader";
import { useAuth } from "../lib/auth-context";
import { loadInspirations, type Inspiration } from "../lib/data";
import { faceFor } from "../lib/face";
import { readStoredLocale, t, type MessageKey, type SupportedLocale } from "../lib/locales";
import { phraseOf } from "../lib/phrase-of";
import { phraseReader } from "../lib/phrase-reads";
import type { ProfileStorageScope } from "../lib/profile-storage";
import { useStaysOnCard } from "../lib/stays-on-card";
import { textLang } from "../lib/text-lang";
import { CARD_LINE_MAX, CARD_MOST, keepCard, readCard, setCardHands, useCardHands, WAKA_CARD_PATH, type CardLine } from "../lib/waka-card";

/** What only a press leads to. Its letters are asked for as the page opens. */
const SAID_LATER: readonly MessageKey[] = ["handCardWhich", "handCardWhichHow", "handCardPress", "handCardAsked", "handCardAnother", "handCardUpright", "handCardFace", "handCardDone", "handCardGive", "handCardChange", "handCardRest", "handCardFull", "handCardNone"];
/** The list while it stands behind that row: nothing of it is read. */
const BEHIND = { ready: async () => [], ended: () => true, photoOf: () => null };
const openHeld = () => import("../components/HeldCard");

/** Gone from the whole list, or a short one that says something else now: it leaves the card. */
export function stillStands(card: readonly CardLine[], rows: readonly Pick<Inspiration, "id" | "preview">[], short: boolean): CardLine[] {
  return card.filter(({ from, words }) => {
    if (from === null) return true;
    const row = rows.find(one => one.id === from);
    return row ? /…$/u.test(row.preview) || phraseOf(row.preview)?.text === words : short;
  });
}

export default function WakaCard(): JSX.Element {
  const { account, profile, isLoading } = useAuth(), navigate = useNavigate();
  const scope = useMemo(() => account && profile ? { accountId: account.id, profileId: profile.id } : null, [account?.id, profile?.id]);
  const leave = useCallback(() => { if (window.history.state?.idx > 0) navigate(-1); else navigate("/", { replace: true }); }, [navigate]);
  if (isLoading || !scope) return <LoadingHome />;
  if (profile?.type && profile.type !== "human") return <Navigate to="/" replace />;
  return <Card key={scope.profileId} scope={scope} locale={profile?.preferredLocale ?? readStoredLocale()} onLeave={leave} />;
}

function Card({ scope, locale, onLeave }: { scope: ProfileStorageScope; locale: SupportedLocale; onLeave: () => void }): JSX.Element {
  const say = (key: MessageKey) => t(locale, key), lang = locale === "ko-KR" ? "ko" : "en", navigate = useNavigate();
  const [card, setCard] = useState(() => readCard(scope)), [step, setStep] = useState<"ready" | "choose">(card.length ? "ready" : "choose");
  const [rows, setRows] = useState<readonly Inspiration[] | null>(null), [failed, setFailed] = useState(false), [asked, setAsked] = useState(0), [told, setTold] = useState<MessageKey | null>(null);
  /* What stood on it when they came to change it stays where it is, lit or not, until they go. */
  const [stood, setStood] = useState<readonly CardLine[]>([]), [writing, setWriting] = useState(false), [rest, setRest] = useState(!card.length);
  const wrote = card.find(line => line.from === null) ?? null;
  useEffect(() => { keepCard(scope, card.map(line => ({ ...line, words: line.words.trim() }))); }, [scope, card]);
  useEffect(() => { void openHeld().catch(() => undefined); void faceFor(SAID_LATER.map(key => t(locale, key)).join("")); }, [locale]);
  useEffect(() => {
    const off = new AbortController();
    setFailed(false);
    loadInspirations(undefined, { scope, signal: off.signal }).then(field => {
      if (off.signal.aborted) return;
      setRows(field.inspirations); setCard(before => { const left = stillStands(before, field.inspirations, field.short); return left.length === before.length ? before : left; });
    }, () => { if (!off.signal.aborted) setFailed(true); });
    return () => off.abort();
  }, [scope, asked]);
  const reader = useMemo(() => rows ? phraseReader(rows) : null, [rows]);
  /* Its last line went while it stood here. */
  useEffect(() => { if (step === "ready" && !card.length) setStep("choose"); }, [step, card.length]);

  const change = () => { setStood(card.filter(line => line.from !== null)); setWriting(wrote !== null); setRest(false); setTold(null); setStep("choose"); };
  /* After 끝 the other person may still be holding it: only the "<" they can see leads on from here, and it leads home. */
  const after = useCardHands(scope) === "back";
  const toReady = () => { setTold(null); if (step === "choose" && card.length) setStep("ready"); };
  const back = () => { if (step === "choose" && card.length) toReady(); else if (after) { setCardHands(scope, null); navigate("/", { replace: true }); } else onLeave(); };
  useStaysOnCard(after, toReady);
  useNativeBack(after ? toReady : back, "waka-card");
  const press = (line: CardLine) => {
    const on = card.some(one => one.from === line.from);
    if (!on && card.length >= CARD_MOST) { setTold("handCardFull"); return; }
    setTold(null); setCard(on ? card.filter(one => one.from !== line.from) : [...card, { from: line.from, words: line.words }]);
  };
  const write = (words: string) => {
    const said = words.replace(/\s+/gu, " ").slice(0, CARD_LINE_MAX);
    setTold(null);
    if (!said.trim()) setCard(card.filter(line => line.from !== null));
    else if (wrote) setCard(card.map(line => line.from === null ? { from: null, words: said } : line));
    else if (card.length < CARD_MOST) setCard([...card, { from: null, words: said }]);
    else setTold("handCardFull");
  };
  /* Back from their hands, or from changing it: the ear is told where it stands. */
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (step === "ready" && document.activeElement === document.body) head.current?.focus({ preventScroll: true }); }, [step]);
  const giving = useRef(false);
  const give = async () => {
    if (!card.length) { setTold("handCardNone"); return; }
    if (giving.current) return;
    giving.current = true;
    try { await openHeld(); } catch { giving.current = false; setTold("handCardFailed"); return; }
    const trimmed = card.map(line => ({ ...line, words: line.words.trim() }));
    keepCard(scope, trimmed);
    /* The page behind the card is the card's own lines, and it is drawn before the card stands on it. */
    flushSync(() => { setCard(trimmed); setStep("ready"); });
    requestAnimationFrame(() => requestAnimationFrame(() => { setCardHands(scope, "theirs"); if (!after) navigate(WAKA_CARD_PATH, { state: { held: true } }); }));
  };

  const choosing = step === "choose", pressed = card.flatMap(line => line.from ?? []);
  const row = (line: CardLine) => <button type="button" className="waka-list-row waka-thread-row waka-phrase-line" aria-pressed={pressed.includes(line.from!)} onClick={() => press(line)}><span className="waka-phrase-line-words" lang={textLang(line.words)}>{line.words}</span></button>;
  return <main className="waka-card waka-card--mine" lang={lang}>
    {choosing ? <ChooseLine key={`${asked} ${rest}`} bare title={say("handCardTitle")} reader={rest ? reader : BEHIND} failed={rest && failed} without={stood.flatMap(line => line.from ?? [])} pressed={pressed} locale={locale} onPress={({ id, text }) => press({ from: id, words: text })}
      first={<>
        <p className="waka-card-hint">{say("handCardHow")}</p>
        {writing ? <input className="waka-card-write" aria-label={say("handCardWrite")} placeholder={say("handCardWriteHint")} maxLength={CARD_LINE_MAX} defaultValue={wrote?.words ?? ""} autoFocus={!wrote} autoComplete="off" enterKeyHint="done"
          data-on={wrote !== null || undefined} onKeyDown={event => { if (event.key === "Enter" && !event.nativeEvent.isComposing) event.currentTarget.blur(); }} onChange={event => write(event.currentTarget.value)} />
          : <button type="button" className="waka-card-write" onClick={() => { if (card.length >= CARD_MOST) setTold("handCardFull"); else { setTold(null); setWriting(true); } }}>{say("handCardWrite")}</button>}
        {stood.length ? <ul className="waka-phrase-lines">{stood.map(line => <li key={line.from}>{row(line)}</li>)}</ul> : null}
        {rest ? null : <button type="button" className="waka-card-again" onClick={() => { setTold(null); setRest(true); }}>{say("handCardRest")}</button>}
        {rest && failed ? <p className="waka-card-hint" role="alert">{say("handCardFailed")} <button type="button" className="waka-card-again" onClick={() => setAsked(n => n + 1)}>{say("worldRetry")}</button></p> : null}
      </>} />
      : <div className="waka-card-ready"><h1 ref={head} tabIndex={-1}>{say("handCardOpen")}</h1><ul className="waka-card-lines">{card.map(({ words }, at) => <li key={at} className="waka-card-line" lang={textLang(words)}>{words}</li>)}</ul></div>}
    <div className="waka-card-under">
      <p className="waka-film-said" role="status">{told ? say(told) : null}</p>
      <div className="waka-film-bar"><BackChevron locale={locale} className="waka-home-bar-round waka-home-bar-back" onBack={back} />
        <div className="waka-film-acts">
          {choosing ? null : <button type="button" onClick={change}>{say("handCardChange")}</button>}
          <button type="button" aria-disabled={!card.length || undefined} onClick={() => { void give(); }}>{say("handCardGive")}</button>
        </div></div>
    </div>
  </main>;
}
