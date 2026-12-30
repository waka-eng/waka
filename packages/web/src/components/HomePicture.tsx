/**
 * ═══ HOME, AS A PICTURE (founder, 2026-12-29) ═════════════════════════════
 *
 * "I want a way to take a screenshot of this view ... exactly the same thing
 * as what I'm like seeing basically here but just remove the bottom thought
 * remove the settings icon and the bottom bar I don't know what the best way
 * to put that capture experience is."
 *
 * NO CARD AND NO SHEET. Home puts its own controls away, and what is left is
 * the picture. The world stands still for it, eyes open, and the finished
 * picture is laid over the very place it was taken of: so what is looked at
 * is the file and not a likeness, and a thumb held on it saves it as on any
 * photo. A window wider than a phone goes dark round what the picture holds.
 *
 * THE FILE IS READY BEFORE THE PRESS. An iPhone opens its share sheet only
 * inside the press that asks, so Share waits, dim, until the picture is made,
 * and the press itself only sends.
 *
 * It replaces the drawn card for a top of mind (`ShareSheet`, 2026-10-15): two
 * ways to share one thought, one of which did not look like it.
 */
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import type { SimApi } from "../canvas/simulation";
import { bubbleOn, takeHomePicture, WHOLE_VIEW, type HomePicture as Taken } from "../lib/home-picture";
import { t, type SupportedLocale } from "../lib/locales";
import type { Inspiration } from "../lib/data";
import { hasPhrase, phraseReader, type PhraseReader } from "../lib/phrase-reads";
import { spaceForWords } from "../lib/space-for-words";
import { SHARE_NOTICE_KEY, useShareImage } from "../lib/use-share-image";
import { BackChevron } from "./BackChevron";
import { DialogSurface } from "./DialogSurface";
import { HomeActionIcon } from "./HomeActionIcon";

const PhrasePicture = lazy(() => import("./PhrasePicture"));

/** The longest home is waited for before it is taken as it stands. */
const STILL_BY_MS = 1200;
/** A window being dragged to a new size is let finish first. */
const RESIZED_MS = 220;

const frame = () => new Promise<void>(done => { requestAnimationFrame(() => done()); });

const saidOn = (root: HTMLElement) => bubbleOn(root)?.querySelector<HTMLElement>(".jar-char-bubble-reading") ?? null;
const cutOff = (root: HTMLElement) => { const said = saidOn(root); return Boolean(said && said.scrollHeight - said.clientHeight > 2); };
/** At twice the text size a long line has no room at all: whoever is sent the
    picture has their own eyes, so its words come down until all of them are in it. */
function wordsFit(root: HTMLElement) {
  const said = saidOn(root), size = said ? parseFloat(getComputedStyle(said).fontSize) : 0;
  for (let by = 0.95; said && by > 0.35 && cutOff(root); by -= 0.05) said.style.fontSize = `${size * by}px`;
}

/** Resolves once the bubble has closed over its row and stopped moving. */
async function homeAtRest(root: HTMLElement, going: () => boolean) {
  const by = performance.now() + STILL_BY_MS;
  let was = "", same = -4;
  while (going() && same < 4 && performance.now() < by) {
    await frame();
    const body = bubbleOn(root)?.querySelector(".jar-char-bubble-body"), r = body?.getBoundingClientRect();
    const row = body?.querySelector<HTMLElement>(":scope > .jar-char-bubble-acts");
    const now = r && !row?.offsetHeight ? `${r.x} ${r.y} ${r.width} ${r.height} ${getComputedStyle(body!).opacity}` : "";
    same = now && now === was ? same + 1 : 0;
    was = now;
  }
}

/** Everything but this box. */
const around = ({ x, y, w, h }: Taken["area"]) => `polygon(evenodd, 0 0, 100% 0, 100% 100%, 0 100%, 0 0, ${x}px ${y}px, ${x + w}px ${y}px, ${x + w}px ${y + h}px, ${x}px ${y + h}px, ${x}px ${y}px)`;

const NAMES = { download: "waka.png", share: "waka.png" };

export function HomePicture({ root, sim, locale, rows, profile, onClose }: {
  root: RefObject<HTMLElement | null>;
  sim: RefObject<SimApi | null>;
  locale: SupportedLocale;
  /** What they saved, for the lines and photos that can go into a picture. */
  rows: readonly Inspiration[];
  profile?: string;
  onClose: () => void;
}) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [taken, setTaken] = useState<(Taken & { url: string; words: string }) | null>(null);
  const [failed, setFailed] = useState(false);
  const [round, setRound] = useState(0);
  const row = useRef<HTMLDivElement>(null);
  const url = useRef<string | null>(null);

  useEffect(() => {
    let here = true, lowered = false;
    const home = root.current, at = sim.current;
    setTaken(null);
    setFailed(false);
    if (url.current) { URL.revokeObjectURL(url.current); url.current = null; }
    void (async () => {
      try {
        if (!home || !at) throw new Error("Home is not standing");
        await homeAtRest(home, () => here);
        /* A picture never cuts a thought: a line still taller than its place gets
           the room larger text gets, WAKA a little lower (`useSpaceForWords`). */
        if (here && cutOff(home)) {
          const slot = bubbleOn(home)!, need = spaceForWords(slot);
          if (need !== null) { lowered = !slot.closest("[data-larger]"); at.makeWay(need, true); await homeAtRest(home, () => here); }
          if (here && cutOff(home)) { wordsFit(home); await homeAtRest(home, () => here); }
        }
        await new Promise<void>(done => at.settleMoves(done));
        if (!here) return;
        at.hold(true);
        const made = await takeHomePicture(home, at, row.current?.getBoundingClientRect().top);
        const link = URL.createObjectURL(made.blob);
        /* Decoded first, so it is laid down whole and the change cannot be seen. */
        const image = new Image();
        image.src = link;
        await image.decode?.().catch(() => undefined);
        if (!here) { URL.revokeObjectURL(link); return; }
        url.current = link;
        setTaken({ ...made, url: link, words: bubbleOn(home)?.querySelector(".jar-char-bubble-reading")?.textContent ?? "" });
      } catch {
        if (here) setFailed(true);
      }
    })();
    return () => { here = false; at?.hold(false); if (lowered) at?.makeWay(null); if (home) saidOn(home)?.style.removeProperty("font-size"); };
  }, [round, root, sim]);
  useEffect(() => () => { if (url.current) URL.revokeObjectURL(url.current); }, []);
  /* Back to the mark that was pressed. It was put away while the dialog closed,
     so the dialog's own return could not reach it. */
  useEffect(() => {
    const home = root.current;
    return () => { requestAnimationFrame(() => {
      if (!document.activeElement || document.activeElement === document.body) home?.querySelector<HTMLElement>(".jar-char-bubble-act--picture")?.focus({ preventScroll: true });
    }); };
  }, [root]);

  /* Turned or resized: another view, so another picture. */
  useEffect(() => {
    let timer = 0, size = `${window.innerWidth}x${window.innerHeight}`;
    const resized = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const now = `${window.innerWidth}x${window.innerHeight}`;
        if (now !== size) { size = now; setRound(n => n + 1); }
      }, RESIZED_MS);
    };
    window.addEventListener("resize", resized);
    return () => { window.clearTimeout(timer); window.removeEventListener("resize", resized); };
  }, []);

  /* THE SAME PICTURE WITH THEIR WORDS IN IT (`PhrasePicture`), one press on, and
     only for whoever has a line that can stand in one. The plain one is as it was. */
  const [dressing, setDressing] = useState(false), [dressed, setDressed] = useState<Blob | null>(null);
  /* A line is looked for once the plain picture stands, so the way in is there
     only when there is one to press. None is shown before that press. What it was opened with stays. */
  const [words, setWords] = useState<PhraseReader | null>(null);
  const dressable = words !== null, mayDress = taken !== null && hasPhrase(rows), from = useRef({ rows, profile });
  from.current = { rows, profile };
  useEffect(() => {
    if (!mayDress || dressable) return;
    let stays = true;
    const { rows, profile } = from.current, reader = phraseReader(rows, profile);
    void reader.ready(1).then(found => { if (stays && found.length) setWords(reader); });
    return () => { stays = false; };
  }, [mayDress, dressable]);
  const here = useRef(taken);
  here.current = taken;
  const homeForWords = useCallback(async () => {
    const home = root.current, at = sim.current, now = here.current;
    if (now?.bubble && now.being && now.area.w === home?.clientWidth && now.area.h === home.clientHeight) return now;
    if (!home || !at) throw new Error("Home is not standing");
    return takeHomePicture(home, at, undefined, true);
  }, [root, sim]);
  /* While they choose there is no picture to send, and the way back is to the one that stood. */
  const [choosing, setChoosing] = useState(false), leave = useRef<(() => boolean) | null>(null);
  const back = () => { if (dressing) { if (leave.current?.()) return; setDressing(false); setDressed(null); setChoosing(false); } else onClose(); };

  const { busy, notice, setNotice, canShare, canCopy, canDownload, download, copy, share } = useShareImage(dressing ? dressed : taken?.blob ?? null, NAMES);
  /* A hand on glass sends it where the phone sends things; a desk keeps a file
     or pastes it. A phone's browser with no share sheet is given the same two. */
  const byHand = useMemo(() => typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches, []);
  const [refused, setRefused] = useState(false);
  useEffect(() => { if (notice === "unavailable") setRefused(true); }, [notice]);
  /* Refused once, it says to download it, so downloading has to be there. */
  const sends = !canDownload || byHand && !refused && (canShare || !taken) && typeof navigator.share === "function";
  /* While one is being sent the press is only refused (the hook does it): a
     control that goes dead under a finger drops the focus with it. */
  const off = dressing ? !dressed : !taken;
  const said = failed ? "worldShareRenderFailed" : notice && notice !== "shared" ? SHARE_NOTICE_KEY[notice] : null;
  const cut = !dressing && taken && window.innerWidth > WHOLE_VIEW;

  return <DialogSurface className="waka-picture" aria-label={say(dressing ? "pictureWordsTitle" : "worldHomePicture")} data-dressing={dressing ? "" : undefined} onClose={back} data-jar-chrome="1" data-jar-interactive="1" aria-busy={!taken && !failed}>
    {taken && !dressing ? <img className="waka-picture-view" src={taken.url} alt={taken.words} draggable={false}
      style={{ left: taken.area.x, top: taken.area.y, width: taken.area.w, height: taken.area.h }} /> : null}
    {cut ? <div className="waka-picture-around" aria-hidden="true" style={{ clipPath: around(taken.area) }} /> : null}
    {dressing && words ? <Suspense fallback={null}><PhrasePicture reader={words} home={homeForWords} locale={locale} onMade={setDressed} onChoosing={setChoosing} leave={leave} /></Suspense> : null}
    {/* The rows are a page, so its way back is where every page has it, and no row runs under it. */}
    {dressing && choosing ? <div className="waka-surface-foot"><div className="waka-bar-line"><BackChevron locale={locale} onBack={back} /></div></div> : <div className="waka-home-bar waka-picture-bar">
      {said ? <div className="waka-home-bar-notice" role={failed ? "alert" : "status"}><span>{say(said)}</span></div> : null}
      {taken && dressable && !dressing && !said ? <button type="button" className="waka-dress-ask" onClick={() => { setNotice(null); setChoosing(true); setDressing(true); }}>{say("pictureWordsAdd")}</button> : null}
      <div ref={row} className="waka-home-bar-row">
        <button type="button" className="waka-home-bar-round waka-home-bar-back" aria-label={say("worldBack")} onClick={back}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m14.5 5.5-6.5 6.5 6.5 6.5" /></svg>
        </button>
        <div className="waka-home-bar-pill">
          {failed ? <button type="button" className="waka-home-bar-door waka-picture-act" onClick={() => setRound(n => n + 1)}>{say("worldRetry")}</button>
            : sends ? <button type="button" className="waka-home-bar-door waka-picture-act" disabled={off} aria-disabled={busy || undefined} onClick={() => void share()}><HomeActionIcon kind="share" />{say("worldShare")}</button>
            : <>
              {canDownload ? <button type="button" className="waka-home-bar-door waka-picture-act" disabled={off} aria-disabled={busy || undefined} onClick={download}>{say("worldHomePictureDownload")}</button> : null}
              {canCopy ? <button type="button" className="waka-home-bar-door waka-picture-act" disabled={off} aria-disabled={busy || undefined} onClick={() => void copy()}>{say("worldHomePictureCopy")}</button> : null}
            </>}
        </div>
      </div>
    </div>}
  </DialogSurface>;
}
