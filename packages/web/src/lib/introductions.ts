/**
 * ═══ INTRODUCTIONS ON HOME (design "Introductions: visit, preview, shared
 * line, chat, ended", 2026-11-29) ═══
 *
 * What home shows of an introduction, and the acts under it. The server
 * decides everything that may be shown (`packages/api/src/lib/introductions.ts`):
 * this adds only the views that answer the person's own press, which the
 * server never stores (the preview sheet, the open chat, the line that
 * answers turning introductions on or off).
 *
 *   ask-consent  the first ask, once: introductions are off until turned on
 *   on / off     the line answering that switch
 *   visit        their creature visits; the two glow in one light; no words
 *   waiting      this side said hello; still light only
 *   ready        both said hello: "See what they'll see" opens the preview
 *   preview      "This is all they'll see": the line (or light only), Send
 *   sent         this side sent; waiting on theirs
 *   shared       both sent: the line between the creatures, Start a chat
 *   chat         the anonymous chat
 *   ended        "Nothing was shared."
 *   people       finding people (`people/PeopleDoor`): WAKA's one offer, somebody at the door, what was just answered
 *
 * NOTHING ONE SIDED: the line is fetched only once the server says both said
 * hello (`ready`), and shown on home only once both approved (`shared`).
 * Not now before that closes this side alone; the other side is told nothing.
 *
 * A LOCAL VIEW NEVER HIDES THE SERVER. The preview and the chat open only
 * over the server's own ready and shared stages; when the server moves on
 * (the other side ended it), they close with it.
 *
 * KEPT FRESH: read on arrival, every few seconds for a minute after every
 * act, every few seconds while the chat is open, whenever the tab comes
 * back, and whenever Settings flips the switch (`INTRODUCTIONS_CHANGED`).
 * Keyed on the profile: another person signing in starts from nothing.
 */
import { useCallback, useEffect, useRef, useState } from "react";

import {
  answerIntroduction,
  dismissIntroduction,
  endIntroduction,
  fetchIntroductionMessages,
  fetchIntroductions,
  previewIntroduction,
  sayIntroductionHello,
  sendIntroductionMessage,
  setIntroductionConsent,
  type ApiIntroductionMessage,
  type ApiIntroductionState,
  type ApiPeopleAtHome,
} from "./api";
import { notPutOff, putOff } from "./put-off";

export type IntroductionStage = "ask-consent" | "on" | "off" | "visit" | "waiting" | "ready" | "preview" | "sent" | "shared" | "chat" | "ended" | "people";

/** Dispatched on `window` when introductions are turned on or off elsewhere (Settings). */
export const INTRODUCTIONS_CHANGED = "waka:introductions-changed";

const POLL_MS = 5_000;
const POLL_FOR_MS = 60_000;
const CHAT_POLL_MS = 4_000;
/** While waiting on the other side (said hello, or sent), a gentle read so
    their answer arrives without a reload. Only while the page is visible. */
const WAITING_POLL_MS = 45_000;

export interface Introductions {
  stage: IntroductionStage | null;
  /** They turned it off: nothing of it stands. */
  off: boolean;
  /** This person's own handle for the introduction on screen, or null. */
  id: string | null;
  /** The approved line on shared and chat, the previewed one on preview; null for light only. */
  line: string | null;
  /** On ended: who ended it, whether this person also turned introductions
      off, and whether anything had been shared before it ended. */
  ended: { by: "you" | "them"; off: boolean; shared: boolean } | null;
  messages: ApiIntroductionMessage[];
  /** On sent: the preview this person approved had no line (light only). */
  sentLightOnly: boolean;
  busy: boolean;
  /** A message could not be sent (too fast, or it ended). */
  sendFailed: boolean;
  turnOn(): void;
  declineAsk(): void;
  sayHello(): void;
  openPreview(): void;
  send(): void;
  notNow(): void;
  closePreview(): void;
  startChat(): void;
  closeChat(): void;
  sendMessage(body: string): Promise<boolean>;
  endAndTurnOff(): void;
  done(): void;
  /** Finding people, as home holds it. */
  people: ApiPeopleAtHome | null;
  /** The offer or somebody at the door was answered. `true`: WAKA has one thing to say to it first, and `peopleSaid` ends that. */
  peopleAnswered(says?: boolean): void;
  peopleSaid(): void;
  /** They just turned it on: WAKA says it goes to look, and goes. */
  peopleOut: boolean;
  /** Not now, for today. */
  peopleLater(id: string): void;
}

type Local = "on" | "off";

const announce = (enabled: boolean) =>
  window.dispatchEvent(new CustomEvent(INTRODUCTIONS_CHANGED, { detail: { enabled, source: "home" } }));

/** `profileId` is the signed-in person's own profile on their own home, or null. */
export function useIntroductions(profileId: string | null): Introductions {
  const active = Boolean(profileId);
  const [server, setServer] = useState<ApiIntroductionState | null>(null);
  const [local, setLocal] = useState<Local | null>(null);
  const [preview, setPreview] = useState<{ id: string; line: string | null } | null>(null);
  const [chatFor, setChatFor] = useState<string | null>(null);
  const [messages, setMessages] = useState<ApiIntroductionMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [sendFailed, setSendFailed] = useState(false);
  const [peopleSays, setPeopleSays] = useState(false);
  const [peopleOut, setPeopleOut] = useState(false);
  const [, setLater] = useState(0);
  const [sentLightOnly, setSentLightOnly] = useState(false);
  const alive = useRef(true);
  const poll = useRef<{ timer: number; until: number }>({ timer: 0, until: 0 });
  useEffect(() => { alive.current = true; return () => { alive.current = false; window.clearTimeout(poll.current.timer); }; }, []);

  /* A GENERATION FOR EVERY READ. Each act, and each change of profile,
     starts a new one; a read that answers for an older generation is
     dropped, so a read in flight when Not now was pressed cannot bring the
     visit back. */
  const generation = useRef(0);
  const fence = useCallback(() => { generation.current += 1; window.clearTimeout(poll.current.timer); }, []);
  const load = useCallback(() => {
    if (!profileId) return;
    const asked = generation.current;
    void fetchIntroductions().then((next) => { if (alive.current && generation.current === asked) setServer(next); }).catch(() => undefined);
  }, [profileId]);
  const pollAwhile = useCallback(() => {
    window.clearTimeout(poll.current.timer);
    poll.current.until = Date.now() + POLL_FOR_MS;
    const tick = () => {
      load();
      if (Date.now() + POLL_MS <= poll.current.until) poll.current.timer = window.setTimeout(tick, POLL_MS);
    };
    tick();
  }, [load]);
  useEffect(() => {
    fence(); setServer(null); setPeopleSays(false); setPeopleOut(false); setLocal(null); setPreview(null); setChatFor(null); setMessages([]);
    if (!active) return undefined;
    load();
    const back = () => { if (document.visibilityState === "visible") load(); };
    const changed = (event: Event) => {
      if ((event as CustomEvent<{ source?: string }>).detail?.source === "people") { setPeopleOut(true); load(); return; }
      if ((event as CustomEvent<{ source?: string }>).detail?.source === "home") return;
      setLocal(null);
      if ((event as CustomEvent<{ enabled?: boolean }>).detail?.enabled) pollAwhile(); else load();
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener(INTRODUCTIONS_CHANGED, changed);
    return () => {
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener(INTRODUCTIONS_CHANGED, changed);
    };
  }, [active, profileId, load, pollAwhile, fence]);

  const shown = server?.available ? server : null;
  const intro = shown?.introduction ?? null;
  const asked = server?.people ?? null, people = asked?.found && profileId && !notPutOff(profileId, [asked.found]).length ? { ...asked, found: null } : asked;
  const stage: IntroductionStage | null =
    intro?.stage === "ready" ? (preview?.id === intro.id ? "preview" : "ready")
      : intro?.stage === "shared" ? (chatFor === intro.id ? "chat" : "shared")
        : intro ? intro.stage
          : local ?? (shown?.offerConsent ? "ask-consent" : people && (peopleSays || peopleOut || people.offer || people.found) ? "people" : null);

  /* WAITING ON THE OTHER SIDE: read again every 45 seconds while visible. */
  const waitingOn = stage === "waiting" || stage === "sent" ? intro!.id : null;
  useEffect(() => {
    if (!waitingOn) return undefined;
    let timer = 0;
    const tick = () => { if (document.visibilityState === "visible") load(); timer = window.setTimeout(tick, WAITING_POLL_MS); };
    timer = window.setTimeout(tick, WAITING_POLL_MS);
    return () => window.clearTimeout(timer);
  }, [waitingOn, load]);

  /* THE CHAT, READ WHILE IT IS OPEN. A 404 means it ended on the other
     side: the state is read again and the chat closes with it. */
  const chatId = stage === "chat" ? intro!.id : null;
  useEffect(() => {
    if (!chatId) return undefined;
    let live = true, timer = 0;
    const read = () => void fetchIntroductionMessages(chatId)
      .then((next) => { if (live) setMessages(next); })
      .catch(() => { if (live) load(); })
      .finally(() => { if (live) timer = window.setTimeout(read, CHAT_POLL_MS); });
    read();
    return () => { live = false; window.clearTimeout(timer); };
  }, [chatId, load]);

  const run = useCallback((work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    fence();
    void work().catch(() => { setLocal(null); setPreview(null); fence(); load(); }).finally(() => { if (alive.current) setBusy(false); });
  }, [busy, load, fence]);
  const land = useCallback((next: NonNullable<ApiIntroductionState["introduction"]>) => {
    setServer((s) => s && { ...s, introduction: next });
  }, []);

  const turnOn = useCallback(() => run(async () => {
    await setIntroductionConsent(true);
    fence(); announce(true);
    setServer((s) => s && { ...s, offerConsent: false, consent: { enabled: true, answered: true } });
    setLocal("on");
    pollAwhile();
  }), [run, fence, pollAwhile]);

  const declineAsk = useCallback(() => run(async () => {
    await setIntroductionConsent(false);
    fence();
    setServer((s) => s && { ...s, offerConsent: false, consent: { enabled: false, answered: true } });
  }), [run, fence]);

  /** Say hello on the light only visit. Nothing is revealed by it. */
  const sayHello = useCallback(() => {
    if (stage !== "visit" || !intro) return;
    const id = intro.id;
    run(async () => { const next = await sayIntroductionHello(id); fence(); land(next); pollAwhile(); });
  }, [run, stage, intro, fence, land, pollAwhile]);

  /** Both said hello: the preview of exactly what they will see. Nothing is sent yet. */
  const openPreview = useCallback(() => {
    if (stage !== "ready" || !intro) return;
    const id = intro.id;
    run(async () => { const { line } = await previewIntroduction(id); setPreview({ id, line }); });
  }, [run, stage, intro]);

  const send = useCallback(() => {
    if (stage !== "preview" || !intro || !preview) return;
    const { id, line } = preview;
    run(async () => { const next = await answerIntroduction(id, "yes", line); fence(); setSentLightOnly(line === null); setPreview(null); land(next); pollAwhile(); });
  }, [run, stage, intro, preview, fence, land, pollAwhile]);

  /** Not now: before both approved it answers no, which closes this side
      only and tells the other side nothing; on the shared line it ends it. */
  const notNow = useCallback(() => {
    if (!intro || intro.stage === "ended") return;
    const id = intro.id;
    const open = intro.stage !== "shared";
    run(async () => {
      const next = open ? await answerIntroduction(id, "no") : await endIntroduction(id, false);
      fence(); setPreview(null); setChatFor(null); setMessages([]); land(next);
    });
  }, [run, intro, fence, land]);

  const closePreview = useCallback(() => setPreview(null), []);
  const startChat = useCallback(() => { if (intro?.stage === "shared") { setSendFailed(false); setChatFor(intro.id); } }, [intro]);
  const closeChat = useCallback(() => { setChatFor(null); setMessages([]); }, []);

  const sendMessage = useCallback(async (body: string) => {
    if (stage !== "chat" || !intro) return false;
    const text = body.trim();
    if (!text) return false;
    try {
      const message = await sendIntroductionMessage(intro.id, text);
      if (alive.current) { setSendFailed(false); setMessages((list) => [...list, message]); }
      return true;
    } catch {
      if (alive.current) { setSendFailed(true); load(); }
      return false;
    }
  }, [stage, intro, load]);

  const endAndTurnOff = useCallback(() => {
    if (!intro) return;
    const id = intro.id;
    run(async () => {
      const next = await endIntroduction(id, true);
      fence(); announce(false); setChatFor(null); setMessages([]);
      setServer((s) => s && { ...s, consent: { enabled: false, answered: true }, introduction: next });
    });
  }, [run, intro, fence]);

  const done = useCallback(() => {
    if (intro?.stage === "ended") {
      const id = intro.id;
      run(async () => { await dismissIntroduction(id); fence(); setServer((s) => s && { ...s, introduction: null }); pollAwhile(); });
      return;
    }
    fence();
    setLocal(null);
  }, [run, intro, fence, pollAwhile]);

  const peopleAnswered = useCallback((says = false) => { fence(); setPeopleSays(says); setServer((s) => s && { ...s, people: { offer: false, found: null } }); }, [fence]);
  const peopleSaid = useCallback(() => { setPeopleSays(false); setPeopleOut(false); load(); }, [load]);
  const peopleLater = useCallback((id: string) => { if (profileId) putOff(profileId, id); setLater((n) => n + 1); }, [profileId]);

  return {
    stage,
    off: Boolean(shown && !shown.consent.enabled && !shown.offerConsent),
    id: intro?.id ?? null,
    line: stage === "preview" ? preview?.line ?? null : intro?.stage === "shared" ? intro.line : null,
    ended: intro?.stage === "ended" ? { by: intro.by, off: intro.off, shared: intro.shared } : null,
    messages: stage === "chat" ? messages : [],
    sentLightOnly: stage === "sent" && sentLightOnly,
    busy, sendFailed,
    turnOn, declineAsk, sayHello, openPreview, send, notNow, closePreview, startChat, closeChat, sendMessage, endAndTurnOff, done, people, peopleAnswered, peopleSaid, peopleOut, peopleLater,
  };
}
