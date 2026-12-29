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
 * SOMEBODY ELSE is not in it: the server keeps out a line that names somebody or
 * comes from their post, and the last scene is changed by writing it, not by
 * picking from lines that were kept out. Every line can be read and left out.
 *
 * WITH LESS MOTION ASKED FOR nothing plays: the last picture stands, with the
 * lines under it. For a screen reader the film is its words, in the same order.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";

import { screenRatio } from "../canvas/scale";
import { BackChevron } from "../components/BackChevron";
import { Door } from "../components/Door";
import { HomeActionIcon } from "../components/HomeActionIcon";
import { LoadingHome } from "../components/LoadingHome";
import { useNativeBack } from "../components/SurfaceHeader";
import { filmFace, filmOn, STAGE, type Film } from "../film/draw";
import { filmPhotosOf } from "../film/photos";
import { filmInWords, filmPhotos, filmScript, isIn, SCENE_MAX, type FilmChoices } from "../film/script";
import { askForReport } from "../lib/api/report";
import { useAuth } from "../lib/auth-context";
import { readStoredLocale, t, type MessageKey, type SupportedLocale } from "../lib/locales";
import { prefersStillness } from "../lib/motion";
import { keepFilmChoices, readFilmChoices } from "../lib/season-film";
import { textLang } from "../lib/text-lang";
import { useShareImage, type HowItWent, type ShareNotice } from "../lib/use-share-image";
import type { ProfileStorageScope } from "../lib/profile-storage";
import type { ReportShown } from "../lib/report-parts";

/** The most a frame may move the film on. A slow phone sees a slower film, never a torn one. */
const LONGEST_FRAME_MS = 120;
/** After the last frame, before the phone is put to work on the file. */
const REST_MS = 500;
const NOTICE: Record<ShareNotice, MessageKey | null> = { download: "filmSaving", downloadFailed: "filmNotSaved", shared: null, copied: null, unavailable: "filmNoPost" };

type Made = { blob: Blob; film: boolean };
const pictureOf = (sheet: HTMLCanvasElement) => new Promise<Blob | null>(done => { sheet.toBlob(done, "image/jpeg", 0.92); });

/** What this phone did, for whoever tries it (`FilmTry`). It goes nowhere from here. */
export type FilmTold = { made: "film" | "picture" | "nothing"; ms: number; size: number; why: string | null } | { sent: HowItWent } | { kept: boolean };

export default function SeasonFilm(): JSX.Element {
  const { account, profile, isLoading } = useAuth(), navigate = useNavigate();
  const locale = profile?.preferredLocale ?? readStoredLocale(), lang = locale === "ko-KR" ? "ko" : "en", say = (key: MessageKey) => t(locale, key);
  const scope = useMemo(() => account && profile ? { accountId: account.id, profileId: profile.id } : null, [account?.id, profile?.id]);
  const [found, setFound] = useState<{ report: ReportShown; photos: FilmPhotos } | null>(null), [failed, setFailed] = useState<"no answer" | "not here" | null>(null), [asked, setAsked] = useState(0);
  const leave = useCallback(() => { if (window.history.state?.idx > 0) navigate(-1); else navigate("/", { replace: true }); }, [navigate]);
  useEffect(() => {
    if (!scope) return undefined;
    let here = true;
    setFailed(null);
    void askForReport().then(async report => {
      const photos = await filmPhotosOf(filmPhotos(report, { lines: {}, scene: null }));
      if (here) setFound({ report, photos });
    }).catch((error: { status?: number }) => { if (here) setFailed(error?.status === 404 ? "not here" : "no answer"); });
    return () => { here = false; };
  }, [scope, asked]);
  /* An old tab or a kept address, where the server has no reports: home, and nothing said. */
  if (failed === "not here") return <Navigate to="/" replace />;
  if (failed) return <Door lang={lang} say={{ key: "failed", line: say("filmFailed") }} act={<button type="button" className="onb-peb onb-peb--lit" onClick={() => setAsked(n => n + 1)}>{say("worldRetry")}</button>}
    quiet={<button type="button" className="onb-quiet" onClick={leave}>{say("worldGoBack")}</button>} />;
  if (isLoading || !found) return <LoadingHome />;
  return <FilmStage {...found} name={profile?.name ?? ""} locale={locale} scope={scope} onLeave={leave} />;
}

type FilmPhotos = ReadonlyMap<string, HTMLCanvasElement>;
/** The film and all that is done to it. `told` hears what the phone did. */
export function FilmStage({ report, photos, name: called, locale, scope, onLeave: leave, told }: { report: ReportShown; photos: FilmPhotos; name: string; locale: SupportedLocale; scope: ProfileStorageScope | null; onLeave: () => void; told?: (what: FilmTold) => void }): JSX.Element {
  const lang = locale === "ko-KR" ? "ko" : "en", say = useCallback((key: MessageKey) => t(locale, key), [locale]);
  const [choices, setChoices] = useState<FilmChoices>(() => readFilmChoices(scope));
  const [begun, setBegun] = useState(!report.quiet), [over, setOver] = useState(false), [round, setRound] = useState(0);
  const [choosing, setChoosing] = useState(false), [writing, setWriting] = useState(false);
  const [made, setMade] = useState<Made | null>(null), [wanted, setWanted] = useState<"post" | "save" | null>(null), [said, setSaid] = useState<MessageKey | null>(null);
  const sheet = useRef<HTMLCanvasElement>(null), tell = useRef(told);
  tell.current = told;
  const still = prefersStillness();
  useNativeBack(() => { if (writing) setWriting(false); else if (choosing) setChoosing(false); else leave(); }, "season-film");

  const change = useCallback((next: FilmChoices) => { setChoices(next); keepFilmChoices(scope, next); }, [scope]);
  const script = useMemo(() => filmScript(report, choices, called, locale), [report, choices, called, locale]);
  const pictures = useMemo(() => filmPhotos(report, choices).flatMap(id => photos.get(id) ?? []), [report, choices, photos]);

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
  }, [plays, script, pictures, round, still]);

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

  const home = <button type="button" className="onb-quiet" onClick={leave}>{say("worldGoBack")}</button>;
  if (report.quiet && !begun) return <Door lang={lang} say={{ key: "quiet", line: say("filmQuiet") }} act={<button type="button" className="onb-peb onb-peb--lit" onClick={() => setBegun(true)}>{say("filmWatch")}</button>} quiet={home} />;
  if (!script) return <OneLine key="ask" lang={lang} line={say(report.film.credits.length ? "filmAskWant" : "filmAskLine")} hint={report.film.credits.length ? say("filmAskHint") : null} say={say} quiet={home}
    onLine={scene => { change({ ...choices, scene }); setBegun(true); }} />;
  if (writing) return <OneLine key="write" begins={script.scene} lang={lang} line={say("filmAskWant")} hint={say("filmAskHint")} say={say} quiet={<button type="button" className="onb-quiet" onClick={() => setWriting(false)}>{say("worldGoBack")}</button>}
    onLine={scene => { change({ ...choices, scene }); setWriting(false); setChoosing(false); setBegun(true); }} />;

  const lines = report.film.credits.filter(line => line.words !== script.scene), words = filmInWords(script);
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
        <p>{say("filmLastHow")}</p>
        <button type="button" className="waka-film-line" lang={textLang(script.scene)} onClick={() => setWriting(true)}>{script.scene}</button>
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
