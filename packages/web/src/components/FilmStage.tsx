/**
 * ═══ A FILM PLAYS, AND THEN IT IS THEIRS ═══════════════════════════════════
 *
 * Lines go by like credits, then one stands large and WAKA looks over it. Then they post it,
 * keep it or watch it again.
 *
 * NOTHING LEAVES THE PHONE UNTIL THEY SEND IT. The file is made here, from the
 * same drawing they watched. It is begun as soon as they have watched, because an
 * iPhone opens its share sheet only inside the press that asks; and where a phone
 * cannot make one, the last picture is what goes.
 *
 * WITH LESS MOTION ASKED FOR nothing plays: the last picture stands, with the
 * lines under it. For a screen reader the film is its words, in the same order.
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { screenRatio } from "../canvas/scale";
import { filmFace, filmOn, STAGE, type Film } from "../film/draw";
import { filmInWords, type FilmScript } from "../film/script";
import { t, type MessageKey, type SupportedLocale } from "../lib/locales";
import { prefersStillness } from "../lib/motion";
import { textLang } from "../lib/text-lang";
import { useShareImage, type HowItWent, type ShareNotice } from "../lib/use-share-image";
import { BackChevron } from "./BackChevron";
import { HomeActionIcon } from "./HomeActionIcon";

/** The most a frame may move the film on. A slow phone sees a slower film, never a torn one. */
const LONGEST_FRAME_MS = 120;
/** After the last frame, before the phone is put to work on the file. */
const REST_MS = 500;
const NOTICE: Record<ShareNotice, MessageKey | null> = { download: "filmSaving", downloadFailed: "filmNotSaved", shared: null, copied: null, unavailable: "filmNoPost" };

type Made = { blob: Blob; film: boolean };
const pictureOf = (sheet: HTMLCanvasElement) => new Promise<Blob | null>(done => { sheet.toBlob(done, "image/jpeg", 0.92); });

/** What this phone did, for whoever tries it (`FilmTry`). It goes nowhere from here. */
export type FilmTold = { made: "film" | "picture" | "nothing"; ms: number; size: number; why: string | null } | { sent: HowItWent } | { kept: boolean };

/** `script` and `pictures` keep their identity while nothing changed in them: a new one plays from the start. `told` hears what the phone did. */
export function FilmStage({ script, pictures, locale, onLeave: leave, told }: { script: FilmScript; pictures: readonly HTMLCanvasElement[]; locale: SupportedLocale; onLeave: () => void; told?: (what: FilmTold) => void }): JSX.Element {
  const lang = locale === "ko-KR" ? "ko" : "en", say = (key: MessageKey) => t(locale, key);
  const [over, setOver] = useState(false), [round, setRound] = useState(0);
  const [made, setMade] = useState<Made | null>(null), [wanted, setWanted] = useState<"post" | "save" | null>(null), [said, setSaid] = useState<MessageKey | null>(null);
  const sheet = useRef<HTMLCanvasElement>(null), tell = useRef(told);
  tell.current = told;
  const still = prefersStillness();

  /* ── it plays, and then it is made ── */
  useEffect(() => {
    const on = sheet.current;
    if (!on) return undefined;
    const off = new AbortController();
    let frame = 0, rest = 0;
    setOver(false); setMade(null); setWanted(null); setSaid(null);
    const make = async () => {
      const paper = document.createElement("canvas"), { FILM, makeFilm } = await import("../film/make-film");
      paper.width = FILM.width; paper.height = FILM.height;
      const began = performance.now();
      let why: string | null = null;
      const heard = (what: "film" | "picture" | "nothing", size = 0) => tell.current?.({ made: what, ms: performance.now() - began, size, why });
      try {
        const film = filmOn(paper, script, pictures), blob = await makeFilm(paper, film.draw, film.lastsMs, off.signal, reason => { why = reason; });
        if (off.signal.aborted) return;
        if (blob) { setMade({ blob, film: true }); heard("film", blob.size); return; }
        film.draw(film.lastsMs);
        const picture = await pictureOf(paper);
        if (off.signal.aborted) return;
        if (picture) { setMade({ blob: picture, film: false }); setSaid("filmOnlyPicture"); heard("picture", picture.size); } else { setSaid("filmNotSaved"); heard("nothing"); }
      } catch (error) { if (!off.signal.aborted) { why ??= String(error); setSaid("filmNotSaved"); heard("nothing"); } }
      finally { paper.width = paper.height = 0; }
    };
    const ends = () => { setOver(true); rest = window.setTimeout(() => void make(), REST_MS); };
    void filmFace(script).then(() => {
      if (off.signal.aborted) return;
      const across = Math.min(1080, Math.max(1, Math.round(on.clientWidth * Math.min(screenRatio() || 1, 3))));
      on.width = across; on.height = Math.round((across * STAGE.height) / STAGE.width);
      let film: Film;
      try { film = filmOn(on, script, pictures); } catch { ends(); return; }
      if (still) { film.draw(film.lastsMs); ends(); return; }
      let at = 0, before: number | null = null;
      const next = (now: number) => {
        at += before === null ? 0 : Math.min(LONGEST_FRAME_MS, now - before); before = now;
        film.draw(at);
        if (at >= film.lastsMs) ends(); else frame = requestAnimationFrame(next);
      };
      frame = requestAnimationFrame(next);
    });
    return () => { off.abort(); cancelAnimationFrame(frame); window.clearTimeout(rest); };
  }, [script, pictures, round, still]);

  const went = useCallback((how: HowItWent) => tell.current?.({ sent: how }), []);
  const name = made?.film === false ? "waka.jpg" : "waka.mp4";
  const { busy, notice, canShare, canDownload, download, share } = useShareImage(made?.blob ?? null, { download: name, share: name }, { went });
  useEffect(() => {
    if (!notice) return;
    setSaid(NOTICE[notice]);
    if (notice === "download" || notice === "downloadFailed") tell.current?.({ kept: notice === "download" });
  }, [notice]);
  const posts = made ? canShare : typeof navigator.share === "function" || !canDownload;
  const go = useCallback((how: "post" | "save") => {
    if (!made) { setWanted(how); setSaid(null); return; }
    if (how === "post") void share(); else download();
  }, [made, share, download]);
  /* Made while they waited. The share sheet opens only inside a press, so one long gone is asked for again. */
  useEffect(() => {
    if (!made || !wanted) return;
    setWanted(null);
    if (wanted === "save") { download(); return; }
    if (canShare && navigator.userActivation?.isActive) void share(); else setSaid(canShare ? "filmReady" : "filmNoPost");
  }, [made, wanted, canShare, share, download]);

  const words = filmInWords(script), only = made?.film === false ? say("filmOnlyPicture") : null, now = wanted ? say("filmMaking") : said ? say(said) : null;
  return <main className="waka-film" lang={lang} data-over={over || undefined} data-still={still || undefined}>
    <div className="waka-film-stage"><canvas ref={sheet} aria-hidden="true" />
      <div className={still ? "waka-film-words" : "sr-only"}><h1>{words[0]}</h1><ul>{words.slice(1).map((one, i) => <li key={i} lang={textLang(one)}>{one}</li>)}</ul></div>
    </div>
    <div className="waka-film-foot">
      {/* That it is a picture stays said, whatever is said after it. */}
      <p className="waka-film-said" role="status">{only && now !== only ? <>{only}<br />{now}</> : now}</p>
      <div className="waka-film-asides">{over && !still ? <button type="button" onClick={() => setRound(n => n + 1)}>{say("filmAgain")}</button> : null}</div>
      <div className="waka-film-bar"><BackChevron locale={locale} className="waka-home-bar-round waka-home-bar-back" onBack={leave} />
        {over ? <div className="waka-film-acts" aria-busy={Boolean(wanted) || busy}>
          {posts ? <button type="button" aria-disabled={wanted !== null || busy || undefined} onClick={() => go("post")}><HomeActionIcon kind="share" />{say("filmPost")}</button> : null}
          {canDownload ? <button type="button" aria-disabled={wanted !== null || busy || undefined} onClick={() => go("save")}>{say("filmSave")}</button> : null}
        </div> : null}
      </div>
    </div>
  </main>;
}
