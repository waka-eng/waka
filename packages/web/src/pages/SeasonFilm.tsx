/**
 * ═══ THE FILM OF THEIR SEASON (docs/goals/a-report-about-me.md) ════════════
 *
 * They press, their own lines go by, and WAKA writes on the glass the one thing
 * still to come. Then it is theirs to send, keep, watch again or change.
 *
 * NOTHING LEAVES THE PHONE UNTIL THEY SEND IT. The film is made here, from the
 * same drawing they watched. It is begun as soon as they have watched, because an
 * iPhone opens its share sheet only inside the press that asks; and where a phone
 * cannot make one, the last picture is what goes.
 *
 * SOMEBODY ELSE (their name, their post) can only be on a last scene they chose
 * themselves. It is asked about once before it is sent, never decided for them.
 *
 * WITH LESS MOTION ASKED FOR nothing plays: the last picture stands, with the
 * lines under it. For a screen reader the film is its words, in the same order.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";

import { screenRatio } from "../canvas/scale";
import { BackChevron } from "../components/BackChevron";
import { DialogSurface } from "../components/DialogSurface";
import { Door } from "../components/Door";
import { HomeActionIcon } from "../components/HomeActionIcon";
import { LoadingHome } from "../components/LoadingHome";
import { useNativeBack } from "../components/SurfaceHeader";
import { filmFace, filmOn, STAGE, type Film } from "../film/draw";
import { filmPhotosOf } from "../film/photos";
import { filmInWords, filmPhotos, filmScript, isIn, SCENE_MAX, sceneChoices, toAskAbout, type FilmChoices } from "../film/script";
import { askForReport } from "../lib/api/report";
import { useAuth } from "../lib/auth-context";
import { readStoredLocale, t, type MessageKey } from "../lib/locales";
import { prefersStillness } from "../lib/motion";
import { keepFilmChoices, readFilmChoices, SEASON_FILM_OPEN } from "../lib/season-film";
import { textLang } from "../lib/text-lang";
import { useShareImage, type ShareNotice } from "../lib/use-share-image";
import type { ReportShown } from "../lib/report-parts";

/** The most a frame may move the film on. A slow phone sees a slower film, never a torn one. */
const LONGEST_FRAME_MS = 120;
/** After the last frame, before the phone is put to work on the file. */
const REST_MS = 500;
const NOTICE: Record<ShareNotice, MessageKey | null> = { download: "filmSaving", downloadFailed: "filmNotSaved", shared: null, copied: null, unavailable: "filmNoPost" };

type Made = { blob: Blob; film: boolean };
const pictureOf = (sheet: HTMLCanvasElement) => new Promise<Blob | null>(done => { sheet.toBlob(done, "image/jpeg", 0.92); });

export default function SeasonFilm(): JSX.Element {
  const { account, profile, isLoading } = useAuth(), navigate = useNavigate();
  const locale = profile?.preferredLocale ?? readStoredLocale(), lang = locale === "ko-KR" ? "ko" : "en", say = useCallback((key: MessageKey) => t(locale, key), [locale]);
  const scope = useMemo(() => account && profile ? { accountId: account.id, profileId: profile.id } : null, [account?.id, profile?.id]);
  const [report, setReport] = useState<ReportShown | null>(null), [failed, setFailed] = useState(false), [asked, setAsked] = useState(0);
  const [choices, setChoices] = useState<FilmChoices>(() => readFilmChoices(scope));
  const [begun, setBegun] = useState(false), [over, setOver] = useState(false), [round, setRound] = useState(0);
  const [choosing, setChoosing] = useState(false), [writing, setWriting] = useState(false), [others, setOthers] = useState(false), agreed = useRef(false);
  const [made, setMade] = useState<Made | null>(null), [wanted, setWanted] = useState<"post" | "save" | null>(null), [said, setSaid] = useState<MessageKey | null>(null);
  const sheet = useRef<HTMLCanvasElement>(null), photos = useRef(new Map<string, HTMLCanvasElement>());
  const still = prefersStillness();
  const leave = useCallback(() => { if (window.history.state?.idx > 0) navigate(-1); else navigate("/", { replace: true }); }, [navigate]);
  useNativeBack(() => { if (choosing) setChoosing(false); else leave(); }, SEASON_FILM_OPEN ? "season-film" : null);

  useEffect(() => {
    if (!scope || !SEASON_FILM_OPEN) return undefined;
    let here = true;
    setFailed(false);
    void askForReport().then(async found => {
      const want = filmPhotos(found, { lines: {}, scene: null });
      photos.current = await filmPhotosOf(want);
      if (here) { setReport(found); setBegun(!found.quiet); }
    }).catch(() => { if (here) setFailed(true); });
    return () => { here = false; };
  }, [scope, asked]);

  const change = useCallback((next: FilmChoices) => { agreed.current = false; setChoices(next); keepFilmChoices(scope, next); }, [scope]);
  const script = useMemo(() => report ? filmScript(report, choices, profile?.name ?? "", locale) : null, [report, choices, profile?.name, locale]);
  const pictures = useMemo(() => report ? filmPhotos(report, choices).flatMap(id => photos.current.get(id) ?? []) : [], [report, choices]);

  /* ── it plays, and then it is made ── */
  const plays = Boolean(script && begun && !choosing);
  useEffect(() => {
    const on = sheet.current;
    if (!plays || !script || !on) return undefined;
    const off = new AbortController();
    let frame = 0, rest = 0;
    setOver(false); setMade(null); setWanted(null); setSaid(null);
    const make = async () => {
      const paper = document.createElement("canvas"), { FILM, makeFilm } = await import("../film/make-film");
      paper.width = FILM.width; paper.height = FILM.height;
      try {
        const film = filmOn(paper, script, pictures), blob = await makeFilm(paper, film.draw, film.lastsMs, off.signal);
        if (off.signal.aborted) return;
        if (blob) { setMade({ blob, film: true }); return; }
        film.draw(film.lastsMs);
        const picture = await pictureOf(paper);
        if (off.signal.aborted) return;
        if (picture) { setMade({ blob: picture, film: false }); setSaid("filmOnlyPicture"); } else setSaid("filmNotSaved");
      } catch { if (!off.signal.aborted) setSaid("filmNotSaved"); }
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
  }, [plays, script, pictures, round, still]);

  const name = made?.film === false ? "waka.jpg" : "waka.mp4";
  const { busy, notice, canShare, canDownload, download, share } = useShareImage(made?.blob ?? null, { download: name, share: name });
  useEffect(() => { if (notice) setSaid(NOTICE[notice]); }, [notice]);
  const posts = made ? canShare : typeof navigator.share === "function" || !canDownload;
  const go = useCallback((how: "post" | "save") => {
    if (!report) return;
    if (how === "post" && !agreed.current && toAskAbout(report, choices)) { setOthers(true); return; }
    if (!made) { setWanted(how); setSaid(null); return; }
    if (how === "post") void share(); else download();
  }, [report, choices, made, share, download]);
  /* Made while they waited. The share sheet opens only inside a press, so one long gone is asked for again. */
  useEffect(() => {
    if (!made || !wanted) return;
    setWanted(null);
    if (wanted === "save") { download(); return; }
    if (canShare && navigator.userActivation?.isActive) void share(); else setSaid(canShare ? "filmReady" : "filmNoPost");
  }, [made, wanted, canShare, share, download]);

  if (!SEASON_FILM_OPEN) return <Navigate to="/" replace />;
  const home = <button type="button" className="onb-quiet" onClick={leave}>{say("worldGoBack")}</button>;
  if (failed) return <Door lang={lang} say={{ key: "failed", line: say("filmFailed") }} act={<button type="button" className="onb-peb onb-peb--lit" onClick={() => setAsked(n => n + 1)}>{say("worldRetry")}</button>} quiet={home} />;
  if (isLoading || !report) return <LoadingHome />;
  if (report.quiet && !begun) return <Door lang={lang} say={{ key: "quiet", line: say("filmQuiet") }} act={<button type="button" className="onb-peb onb-peb--lit" onClick={() => setBegun(true)}>{say("filmWatch")}</button>} quiet={home} />;
  if (!script) return <OneLine key="ask" lang={lang} line={say(report.film.credits.length ? "filmAskWant" : "filmAskLine")} hint={report.film.credits.length ? say("filmAskHint") : null} say={say} quiet={home}
    onLine={scene => { change({ ...choices, scene }); setBegun(true); }} />;
  if (writing) return <OneLine key="write" begins={script.scene} lang={lang} line={say("filmAskWant")} hint={say("filmAskHint")} say={say} quiet={<button type="button" className="onb-quiet" onClick={() => setWriting(false)}>{say("worldGoBack")}</button>}
    onLine={scene => { change({ ...choices, scene }); setWriting(false); setChoosing(false); setBegun(true); }} />;

  const lines = report.film.credits, asks = toAskAbout(report, choices), scenes = sceneChoices(report, choices), words = filmInWords(script), from = { someone: say("filmSomeone"), post: say("filmTheirPost") };
  if (choosing) return <main className="waka-film waka-film--lines" lang={lang}>
    <div className="waka-film-column">
      {lines.length ? <section aria-labelledby="film-lines">
        <h1 id="film-lines">{say("filmLines")}</h1>
        <p>{say("filmLinesHow")}</p>
        <ul>{lines.map(line => <li key={line.words}><button type="button" className="waka-film-line" aria-pressed={isIn(line, choices)} lang={textLang(line.words)}
          onClick={() => change({ ...choices, lines: { ...choices.lines, [line.words]: !isIn(line, choices) } })}>{line.words}</button></li>)}</ul>
      </section> : null}
      <section aria-labelledby="film-last">
        <h2 id="film-last">{say("filmLast")}</h2>
        <ul role="radiogroup" aria-labelledby="film-last">{scenes.map(one => <li key={one} role="presentation"><button type="button" role="radio" className="waka-film-line" aria-checked={one === script.scene} lang={textLang(one)}
          onClick={() => change({ ...choices, scene: one === report.film.scene ? null : one })}>{one}</button></li>)}
          <li role="presentation"><button type="button" className="waka-film-line waka-film-write" onClick={() => setWriting(true)}>{say("filmWriteOne")}</button></li></ul>
      </section>
    </div>
    <div className="waka-film-bar"><BackChevron locale={locale} className="waka-home-bar-round waka-home-bar-back" onBack={() => setChoosing(false)} />
      <div className="waka-film-acts"><button type="button" onClick={() => setChoosing(false)}>{say("filmWatch")}</button></div></div>
  </main>;

  return <main className="waka-film" lang={lang} data-over={over || undefined} data-still={still || undefined}>
    <div className="waka-film-stage"><canvas ref={sheet} aria-hidden="true" />
      <div className={still ? "waka-film-words" : "sr-only"}><h1>{words[0]}</h1><ul>{words.slice(1).map((one, i) => <li key={i} lang={textLang(one)}>{one}</li>)}</ul></div>
    </div>
    <div className="waka-film-foot">
      <p className="waka-film-said" role="status">{wanted ? say("filmMaking") : said ? say(said) : null}</p>
      <div className="waka-film-asides">{over ? <>
        {still ? null : <button type="button" onClick={() => setRound(n => n + 1)}>{say("filmAgain")}</button>}
        <button type="button" onClick={() => setChoosing(true)}>{say("filmChange")}</button>
      </> : null}</div>
      <div className="waka-film-bar"><BackChevron locale={locale} className="waka-home-bar-round waka-home-bar-back" onBack={leave} />
        {over ? <div className="waka-film-acts" aria-busy={Boolean(wanted) || busy}>
          {posts ? <button type="button" aria-disabled={wanted !== null || busy || undefined} onClick={() => go("post")}><HomeActionIcon kind="share" />{say("filmPost")}</button> : null}
          {canDownload ? <button type="button" aria-disabled={wanted !== null || busy || undefined} onClick={() => go("save")}>{say("filmSave")}</button> : null}
        </div> : null}
      </div>
    </div>
    {others && asks ? <DialogSurface className="waka-film-others" aria-labelledby="film-others" onClose={() => setOthers(false)}>
      <p id="film-others">{say("filmAskOthers")}</p>
      <p className="waka-film-whose"><span lang={textLang(asks.words)}>{asks.words}</span><small>{from[asks.ask]}</small></p>
      <div className="waka-film-bar"><BackChevron locale={locale} className="waka-home-bar-back" onBack={() => setOthers(false)} />
        <div className="waka-film-acts">
          <button type="button" onClick={() => { agreed.current = true; setOthers(false); go("post"); }}>{say("filmWithThem")}</button>
          <button type="button" onClick={() => { setOthers(false); setChoosing(true); }}>{say("filmWithout")}</button>
        </div></div>
    </DialogSurface> : null}
  </main>;
}

/** WAKA asks for one line, or gives them the one that stands to put in fewer words. It stays on this phone, in the film and nowhere else. */
function OneLine({ begins = "", lang, line, hint, say, quiet, onLine }: { begins?: string; lang: string; line: string; hint: string | null; say: (key: MessageKey) => string; quiet: JSX.Element; onLine: (words: string) => void }): JSX.Element {
  const [words, setWords] = useState(begins);
  const send = (event: FormEvent) => { event.preventDefault(); const one = words.replace(/\s+/gu, " ").trim(); if (one) onLine(one); };
  return <Door lang={lang} say={{ key: line, line, note: hint }} quiet={quiet} act={<form className="waka-film-ask" onSubmit={send}>
    <input className="onb-well" aria-label={say("filmLine")} maxLength={SCENE_MAX} value={words} onChange={event => setWords(event.currentTarget.value)} enterKeyHint="go" autoComplete="off" />
    <button type="submit" className="onb-peb onb-peb--lit" disabled={!words.trim()}>{say("filmWatch")}</button>
  </form>} />;
}
