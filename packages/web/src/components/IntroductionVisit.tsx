/**
 * ═══ AN INTRODUCTION, ON HOME (design "Introductions: visit, preview,
 * shared line, chat, ended", 2026-11-29) ═══
 *
 * The founder's rule is the design: nothing of either person's saves,
 * readings or principles is ever shown. So first contact is light only.
 *
 *   1. The visit. Their creature comes in beside yours, in its own lavender
 *      light (`Companion lavender`), and the two glow in one shared pool:
 *      warm from you, lavender from them. No words about what is shared.
 *      Say hello and Not now are plain pebbles under the pair.
 *   2. Said hello. Still light only, a quiet line until they say hello too.
 *      Nothing about the line exists on this side yet.
 *   3. Both said hello. "See what they'll see" raises the preview: "This is
 *      all they'll see", the one line (WAKA's words) or, for light only,
 *      nothing but your creature. Send approves exactly that.
 *   4. Sent. A quiet line until they send too.
 *   5. Shared. The line wells up in light between the two creatures; Start a
 *      chat opens the anonymous chat (`IntroductionChat`).
 *   6. Ended. "Nothing was shared." when nothing was; "This introduction
 *      ended." after a shared line and chat.
 *
 * MOTION ONLY WHERE SOMETHING ARRIVED OR WAS PRESSED: the guest's glide and
 * the pool's bloom when the visit arrives, the sheet rising on Say hello, the
 * line welling up when both have said hello, a message landing. At rest
 * nothing moves.
 *
 * THE VISITOR IS THE REAL CREATURE (`Companion`, the world's own rest pose,
 * the same body for everyone so it carries nothing of them), a little smaller
 * than yours because it is a guest at your home, facing you.
 */
import { BubbleActs } from "./UnderWaka";
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";

import { Companion } from "./Companion";
import { DialogSurface } from "./DialogSurface";
import { SurfaceHeader } from "./SurfaceHeader";
import type { Introductions } from "../lib/introductions";
import { t, type SupportedLocale } from "../lib/locales";
import { fetchIntroductionMessages } from "../lib/api/introductions";
import { keepTyped, leftUnanswered, readTyped, wordsSeen, wordsWent } from "../lib/typed-answers";
import { typedSince } from "../lib/typed-since";
import { useTyper } from "../lib/use-typer";
import { CREATURE_MARK } from "../character/sizes";

/** The guest is drawn at this share of your creature's size. */
const GUEST_SCALE = 0.82;
/** The chat's two creatures. */
const PAIR_SIZE = 56;

type Say = (key: Parameters<typeof t>[1]) => string;

/** The consent ask and its answers, in the bubble's own voice. Null otherwise. */
export function IntroductionBubble({ intro, locale }: { intro: Introductions; locale: SupportedLocale }): JSX.Element | null {
  const say: Say = (key) => t(locale, key);
  const { stage } = intro;
  if (stage !== "ask-consent" && stage !== "on" && stage !== "off") return null;
  const act = (label: string, onClick: () => void) => (
    <button type="button" className="jar-char-bubble-act" disabled={intro.busy} onClick={onClick}>{label}</button>
  );
  return (
    <div className="jar-char-bubble waka-intro-bubble" data-jar-chrome="1" data-jar-interactive="1" data-intro-stage={stage}>
      <span className="jar-char-bubble-body">
        {stage === "ask-consent" ? <>
          <span className="jar-char-bubble-of">{say("kindAsks")}</span>
          <span className="jar-char-bubble-all"><span className="jar-char-bubble-reading">{say("introAskConsent")}</span>
            <span className="waka-intro-fine">{say("introAskFine")}</span></span>
          <BubbleActs>{act(say("introTurnOn"), intro.turnOn)}{act(say("introNotNow"), intro.declineAsk)}</BubbleActs>
        </> : <>
          <span className="jar-char-bubble-reading">{say(stage === "on" ? "introOn" : "introOff")}</span>
          <BubbleActs>{act(say("introDone"), intro.done)}</BubbleActs>
        </>}
      </span>
    </div>
  );
}

/** The stages drawn on home itself, around your creature. */
export const introOnHome = (stage: Introductions["stage"]) =>
  stage === "visit" || stage === "waiting" || stage === "ready" || stage === "preview" || stage === "sent" || stage === "shared" || stage === "ended";

/** A line in light, its words coming up in three soft steps. */
function LightLine({ line, className, well = false }: { line: string; className?: string; well?: boolean }): JSX.Element {
  const words = line.split(/\s+/u);
  const third = Math.ceil(words.length / 3);
  const parts = well ? [words.slice(0, third), words.slice(third, third * 2), words.slice(third * 2)].filter((p) => p.length) : [words];
  return (
    <p className={`waka-intro-line${className ? ` ${className}` : ""}`}>
      {parts.map((part, index) => (
        <span key={index} className={well ? "waka-intro-phrase" : undefined} style={well ? { "--intro-step": index } as CSSProperties : undefined}>
          {part.join(" ")}{index < parts.length - 1 ? " " : ""}
        </span>
      ))}
    </p>
  );
}

/**
 * The light, the guest and the acts, on your creature's line
 * (`--jar-char-mid`). `size` is your creature's drawn size, from the world.
 */
export function IntroductionScene({ intro, locale, size }: { intro: Introductions; locale: SupportedLocale; size: number }): JSX.Element | null {
  const say: Say = (key) => t(locale, key);
  const { stage } = intro;
  if (!introOnHome(stage)) return null;
  const guest = Math.round(size * GUEST_SCALE);
  /* Your body's half width, a breath, then the guest's: `aspect` 1.15 puts
     each half at about 0.58 of the size. */
  const reach = Math.round(size * 0.58 + size * 0.08 + guest * 0.58);
  const style = { "--intro-size": `${size}px`, "--intro-guest": `${guest}px`, "--intro-reach": `${reach}px` } as CSSProperties;
  const pebble = (label: string, lit: boolean, onClick: () => void) => (
    <button type="button" className="waka-intro-act" data-lit={lit ? "" : undefined} disabled={intro.busy} onClick={onClick}>{label}</button>
  );
  if (stage === "ended") {
    /* "Nothing was shared." only when nothing was; after a shared line and
       chat it says plainly that it ended. */
    const shared = Boolean(intro.ended?.shared);
    const note = intro.ended?.off ? say("introEndedOff") : shared ? null : say("introEndedByYou");
    return (
      <div className="waka-intro-scene" style={style} data-intro-stage={stage} data-jar-chrome="1">
        <div className="waka-intro-done" role="status">
          <p className="waka-intro-done-title">{say(shared ? "introEndedShared" : "introEndedTitle")}</p>
          {note ? <p className="waka-intro-done-note">{note}</p> : null}
          <span className="waka-intro-acts-row">{pebble(say("introDone"), false, intro.done)}</span>
        </div>
      </div>
    );
  }
  return (
    <div className="waka-intro-scene" style={style} data-intro-stage={stage} data-jar-chrome="1">
      <span className="waka-intro-pool" aria-hidden="true" />
      <span className="waka-intro-guest">
        <Companion size={guest} lavender pressable={false} label={say("introSomeone")} />
      </span>
      {stage === "shared" && intro.line ? (
        <div className="waka-intro-ribbon">
          <LightLine line={intro.line} well />
          <span className="waka-intro-drop waka-intro-drop--warm" aria-hidden="true" />
          <span className="waka-intro-drop waka-intro-drop--lav" aria-hidden="true" />
        </div>
      ) : null}
      <div className="waka-intro-acts" data-jar-interactive="1">
        {stage === "waiting" || stage === "ready" || stage === "sent" ? (
          <p className="waka-intro-quiet" role="status">{say(stage === "waiting" ? "introWaiting" : stage === "ready" ? "introReady"
            : intro.sentLightOnly ? "introSentLightOnly" : "introSent")}</p>
        ) : null}
        <span className="waka-intro-acts-row">
          {stage === "visit" ? <>{pebble(say("introHello"), true, intro.sayHello)}{pebble(say("introNotNow"), false, intro.notNow)}</>
            : stage === "ready" || stage === "preview" ? <>{pebble(say("introSeePreview"), true, intro.openPreview)}{pebble(say("introNotNow"), false, intro.notNow)}</>
            : stage === "shared" ? <>{pebble(say("introStartChat"), true, intro.startChat)}{pebble(say("introNotNow"), false, intro.notNow)}</>
              : pebble(say("introNotNow"), false, intro.notNow)}
        </span>
      </div>
    </div>
  );
}

/** "This is all they'll see": the sheet Say hello raises. Send approves exactly this. */
export function IntroductionPreview({ intro, locale }: { intro: Introductions; locale: SupportedLocale }): JSX.Element | null {
  const say: Say = (key) => t(locale, key);
  if (intro.stage !== "preview") return null;
  return (
    <>
      <button className="waka-intro-scrim" type="button" tabIndex={-1} aria-hidden="true" onClick={intro.closePreview} />
      <DialogSurface className="waka-intro-sheet" aria-label={say("introPreviewTitle")} onClose={intro.closePreview} data-jar-chrome="1" data-jar-interactive="1">
        <SurfaceHeader locale={locale} back={{ kind: "close", onBack: intro.closePreview }} />
        <h2 className="waka-intro-sheet-title">{say("introPreviewTitle")}</h2>
        {intro.line ? <LightLine line={intro.line} /> : (
          <div className="waka-intro-sheet-light" aria-hidden="true"><Companion size={CREATURE_MARK} pressable={false} /></div>
        )}
        <p className="waka-intro-sheet-note">{say(intro.line ? "introPreviewNote" : "introPreviewLightOnly")}</p>
        <span className="waka-intro-acts-row">
          <button type="button" className="waka-intro-act" data-lit="" disabled={intro.busy} onClick={intro.send}>{say("introSend")}</button>
          <button type="button" className="waka-intro-act" disabled={intro.busy} onClick={intro.notNow}>{say("introNotNow")}</button>
        </span>
      </DialogSurface>
    </>
  );
}

/** The anonymous chat. WAKA never names either person; they may tell each other. */
export function IntroductionChat({ intro, locale }: { intro: Introductions; locale: SupportedLocale }): JSX.Element | null {
  const say: Say = (key) => t(locale, key);
  /* THE DRAFT BELONGS TO ONE INTRODUCTION: words half typed to one person
     are never carried into a chat with someone else. */
  const [draftOf, setDraftOf] = useState<{ id: string | null; text: string }>({ id: intro.id, text: "" });
  const draft = draftOf.id === intro.id ? draftOf.text : "";
  const scope = useTyper(), about = `intro:${intro.id}`, open = useRef<string | null>(null); open.current = intro.stage === "chat" ? intro.id : null;
  const setDraft = (text: string) => { setDraftOf({ id: intro.id, text }); if (intro.id) keepTyped(scope, about, { text }); };
  const list = useRef<HTMLDivElement>(null);
  const count = intro.messages.length;
  useEffect(() => { const node = list.current; if (node) node.scrollTop = node.scrollHeight; }, [count]);
  useEffect(() => { setDraftOf({ id: intro.id, text: (intro.id && readTyped(scope, about)?.text) || "" }); }, [intro.id, scope]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (intro.stage === "chat") wordsSeen(scope, about); }, [intro.stage, about, scope]);
  if (intro.stage !== "chat") return null;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text) return;
    const sentFor = intro.id;
    const before = new Set(intro.messages.map((message) => message.id));
    void intro.sendMessage(text).then((sent) => { if (sent) wordsWent(scope, about, text); else if (sentFor && open.current !== sentFor) void leftUnanswered(scope, about, text, async () => (await fetchIntroductionMessages(sentFor)).some((message) => message.mine && message.body === text && !before.has(message.id)));
      if (sent) setDraftOf((now) => (now.id === sentFor ? { id: sentFor, text: typedSince(now.text, text) } : now)); });
  };
  return (
    <DialogSurface className="waka-intro-chat" modal={false} focusFirst={false} escapeLeavesAsModal={false}
      aria-label={say("introChatTitle")} onClose={intro.closeChat} data-jar-chrome="1" data-jar-interactive="1">
      <SurfaceHeader locale={locale} back={{ kind: "close", onBack: intro.closeChat }} title={say("introChatTitle")} />
      <div className="waka-intro-chat-top">
        <span className="waka-intro-pair" aria-hidden="true">
          <Companion size={PAIR_SIZE} pressable={false} />
          <span className="waka-intro-pair-guest"><Companion size={Math.round(PAIR_SIZE * 0.86)} lavender pressable={false} /></span>
        </span>
        {intro.line ? <p className="waka-intro-chat-line">{intro.line}</p> : null}
        <p className="waka-intro-chat-note">{say("introChatNote")}</p>
        <button type="button" className="waka-intro-end" disabled={intro.busy} onClick={intro.endAndTurnOff}>{say("introEndOff")}</button>
      </div>
      <div className="waka-intro-messages" ref={list} aria-live="polite">
        {intro.messages.map((message) => (
          <p key={message.id} className="waka-intro-message" data-mine={message.mine ? "" : undefined}>{message.body}</p>
        ))}
      </div>
      {intro.sendFailed ? <p className="waka-intro-chat-failed" role="alert">{say("introMessageFailed")}</p> : null}
      <form className="waka-intro-composer" onSubmit={submit}>
        <input type="text" value={draft} maxLength={500} onChange={(event) => setDraft(event.target.value)}
          placeholder={say("introMessagePlaceholder")} aria-label={say("introMessagePlaceholder")} />
        <button type="submit" className="waka-intro-send">{say("introSend")}</button>
      </form>
    </DialogSurface>
  );
}
