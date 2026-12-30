/**
 * ═══ THE FILM OF THEIR SEASON (docs/goals/a-report-about-me.md) ════════════
 *
 * NOTHING PLAYS BEFORE THEY PICKED. Their own lines stand in the dark. The ones they
 * press light up, as they will in the film, and those go by; then one is picked, or
 * written, for the last scene. No rule can know which line hurts or which name is a
 * friend's, so none of them is lit for them.
 *
 * ONE QUESTION AT A TIME, on the same list. Two were drawn against it: a circle on
 * every line for the last scene (two things to press in a row, and at 320 the lines
 * wrapped round it), and both questions on one page (the same lines twice).
 *
 * THE LINES THEY PRESS AND THE FILM NEVER LEAVE THE PHONE UNLESS THEY POST IT. The
 * server is asked for lines and for the photos of those offered, before anything is
 * pressed, and is told nothing (`season-film-stays.test`). One thing it can see: the
 * typeface comes in ninety-two files split by letter, so writing the last scene may ask for one or
 * two of them that the page had not used yet. That says a letter of a group was used, never which
 * letter, or a word. All of them at once is three megabytes, too much to take from somebody's data for that.
 *
 * SOMEBODY ELSE. The rule for a name knows few of them, so the page says it over every
 * line, and one it does know is asked about once more just before it plays.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";

import { BackChevron } from "../components/BackChevron";
import { Door } from "../components/Door";
import { FilmStage } from "../components/FilmStage";
import { LoadingHome } from "../components/LoadingHome";
import { useNativeBack } from "../components/SurfaceHeader";
import { readPhotos, sheetsOf, type PhotoFiles } from "../film/photos";
import { filmScript, naming, photosOf, pressed, same, SCENE_MAX, standing, without, type FilmPicks } from "../film/pick";
import type { FilmScript } from "../film/script";
import { readFilmLines } from "../lib/api/report";
import { useAuth } from "../lib/auth-context";
import { faceFor } from "../lib/face";
import { readStoredLocale, t, type MessageKey, type SupportedLocale } from "../lib/locales";
import type { ProfileStorageScope } from "../lib/profile-storage";
import type { FilmLine, FilmLines } from "../lib/report-parts";
import { keepFilmPicks, readFilmPicks } from "../lib/season-film";
import { textLang } from "../lib/text-lang";

export default function SeasonFilm(): JSX.Element {
  const { account, profile, isLoading } = useAuth(), navigate = useNavigate();
  const locale = profile?.preferredLocale ?? readStoredLocale(), say = (key: MessageKey) => t(locale, key);
  const scope = useMemo(() => account && profile ? { accountId: account.id, profileId: profile.id } : null, [account?.id, profile?.id]);
  const [found, setFound] = useState<FilmLines | null>(null), [failed, setFailed] = useState<"no answer" | "not here" | null>(null), [asked, setAsked] = useState(0);
  const leave = useCallback(() => { if (window.history.state?.idx > 0) navigate(-1); else navigate("/", { replace: true }); }, [navigate]);
  useEffect(() => {
    if (!scope) return undefined;
    const off = new AbortController();
    setFailed(null);
    readFilmLines(off.signal).then(setFound, (error: { status?: number }) => { if (!off.signal.aborted) setFailed(error?.status === 404 ? "not here" : "no answer"); });
    return () => off.abort();
  }, [scope, asked]);
  /* An old tab or a kept address, where the server has none of this: home, and nothing said. */
  if (failed === "not here") return <Navigate to="/" replace />;
  if (failed) return <Door lang={locale === "ko-KR" ? "ko" : "en"} say={{ key: "failed", line: say("filmFailed") }} act={<button type="button" className="onb-peb onb-peb--lit" onClick={() => setAsked(n => n + 1)}>{say("worldRetry")}</button>}
    quiet={<button type="button" className="onb-quiet" onClick={leave}>{say("worldGoBack")}</button>} />;
  if (isLoading || !found || !scope) return <LoadingHome />;
  return <FilmPicking found={found} name={profile?.name ?? ""} locale={locale} scope={scope} onLeave={leave} />;
}

const SAID_LATER: readonly MessageKey[] = ["filmSomebody", "filmSomebodyFine", "filmSomebodyOut", "filmFull", "filmLastFirst", "filmPlaces", "filmSaid", "filmWhichLast", "filmWhichLastHow", "filmWrite", "filmWatch", "filmAskWant", "filmAskHint"];
type Step = "quiet" | "lines" | "last" | "write" | "naming" | "film";
function FilmPicking({ found, name, locale, scope, onLeave }: { found: FilmLines; name: string; locale: SupportedLocale; scope: ProfileStorageScope; onLeave: () => void }): JSX.Element {
  const lang = locale === "ko-KR" ? "ko" : "en", say = (key: MessageKey) => t(locale, key), { lines } = found, first: Step = lines.length ? "lines" : "write";
  const [picks, setPicks] = useState<FilmPicks>(() => standing(readFilmPicks(scope), lines)), [step, setStep] = useState<Step>(found.quiet ? "quiet" : first), [full, setFull] = useState(false), [lacks, setLacks] = useState(false);
  const [film, setFilm] = useState<{ script: FilmScript; pictures: HTMLCanvasElement[] } | null>(null), fine = useRef<string[]>([]);
  /* What they wrote stands with the lines, lit while it is the last: it never plays unseen, and pressing another does not lose it. */
  const [wrote, setWrote] = useState(picks.last?.from === null ? picks.last.words : null);
  /* What stands is what is kept: a pick whose inspiration is gone leaves this device now, not when they next press. */
  useEffect(() => { keepFilmPicks(scope, picks); }, [scope, picks]);
  const back = () => { setFull(false); setLacks(false); if (step === "film" || step === "naming" || step === "write" && lines.length) setStep(lines.length ? "last" : "write"); else if (step === "last") setStep("lines"); else onLeave(); };
  useNativeBack(back, "season-film");

  /* What is said only after some presses, drawn out of sight now: its letters are asked for whatever is pressed. */
  useEffect(() => { void faceFor(SAID_LATER.map(key => t(locale, key)).join("")); }, [locale]);
  const photos = useRef<PhotoFiles>(new Map());
  useEffect(() => { const off = new AbortController(); photos.current = readPhotos(lines, off.signal); return () => off.abort(); }, [lines]);
  const play = (chosen: FilmPicks) => {
    /* Nothing is asked about a film there is none of yet: first which line it ends on. */
    if (!chosen.last) { setStep(lines.length ? "last" : "write"); setLacks(true); return; }
    if (naming(chosen).some(words => !fine.current.includes(words))) { setStep("naming"); return; }
    const script = filmScript(found, chosen, name, locale);
    if (!script) return;
    setFilm(null); setStep("film");
    void sheetsOf(photosOf(chosen, lines), photos.current).then(pictures => setFilm({ script, pictures }));
  };

  const home = <button type="button" className="onb-quiet" onClick={back}>{say("worldGoBack")}</button>;
  if (step === "quiet") return <Door lang={lang} say={{ key: "quiet", line: say("filmQuiet") }} act={<button type="button" className="onb-peb onb-peb--lit" onClick={() => setStep(first)}>{say("filmWatch")}</button>} quiet={home} />;
  if (step === "write") return <OneLine begins={wrote ?? ""} lang={lang} say={say} quiet={home} onLine={words => { setWrote(words); const next: FilmPicks = { ...picks, last: { from: null, words } }; setPicks(next); play(next); }} />;
  if (step === "naming") {
    const named = naming(picks);
    return <Door lang={lang} say={{ key: "naming", line: say("filmSomebody"), note: named.join("\n") }} act={<button type="button" className="onb-peb onb-peb--lit" onClick={() => { fine.current = [...fine.current, ...named]; play(picks); }}>{say("filmSomebodyFine")}</button>}
      quiet={<button type="button" className="onb-quiet" onClick={() => { const next = without(picks, named); if (!next.last && picks.last?.from === null) setWrote(null); setPicks(next); play(next); }}>{say("filmSomebodyOut")}</button>} />;
  }
  if (step === "film") return film ? <FilmStage {...film} locale={locale} onLeave={back} /> : <LoadingHome />;

  const last = step === "last", lit = (line: FilmLine) => last ? same(picks.last, line) : picks.goBy.some(one => same(one, line));
  const press = (line: FilmLine) => {
    if (last) { setLacks(false); setPicks({ ...picks, last: { from: line.from, words: line.words } }); return; }
    const next = pressed(picks, line);
    setFull(next === picks); setPicks(next);
  };
  return <main key={step} className="waka-film waka-film--lines" lang={lang}>
    <div className="waka-film-column">
      <h1 id="film-asks">{say(last ? "filmWhichLast" : "filmWhich")}</h1>
      <p>{say(last ? "filmWhichLastHow" : "filmWhichHow")}</p>
      <ul aria-labelledby="film-asks">
        {last && wrote ? <li><button type="button" className="waka-film-line" aria-pressed={picks.last?.from === null} lang={textLang(wrote)} onClick={() => { setLacks(false); setPicks({ ...picks, last: { from: null, words: wrote } }); }}>{wrote}</button></li> : null}
        {lines.map(line => <li key={`${line.from} ${line.words}`}><button type="button" className="waka-film-line" aria-pressed={lit(line)} lang={textLang(line.words)} onClick={() => press(line)}>{line.words}</button></li>)}</ul>
    </div>
    <div className="waka-film-under">
      <p className="waka-film-said" role="status">{last ? lacks ? say("filmLastFirst") : null : full ? say("filmFull") : null}</p>
      <div className="waka-film-bar"><BackChevron locale={locale} className="waka-home-bar-round waka-home-bar-back" onBack={back} />
        <div className="waka-film-acts">{last ? <>
          <button type="button" onClick={() => setStep("write")}>{say("filmWrite")}</button>
          <button type="button" aria-disabled={!picks.last || undefined} onClick={() => play(picks)}>{say("filmWatch")}</button>
        </> : <button type="button" onClick={() => { setFull(false); setStep("last"); }}>{say("filmNext")}</button>}</div></div>
    </div>
  </main>;
}

/** The last scene in words of their own. It stays on this phone, in the film and nowhere else. */
function OneLine({ begins, lang, say, quiet, onLine }: { begins: string; lang: string; say: (key: MessageKey) => string; quiet: JSX.Element; onLine: (words: string) => void }): JSX.Element {
  const [words, setWords] = useState(begins);
  const send = (event: FormEvent) => { event.preventDefault(); const one = words.replace(/\s+/gu, " ").trim(); if (one) onLine(one); };
  return <Door lang={lang} say={{ key: "write", line: say("filmAskWant"), note: say("filmAskHint") }} quiet={quiet} act={<form className="waka-film-ask" onSubmit={send}>
    <input className="onb-well" aria-label={say("filmLine")} maxLength={SCENE_MAX} value={words} onChange={event => setWords(event.currentTarget.value)} enterKeyHint="go" autoComplete="off" />
    <button type="submit" className="onb-peb onb-peb--lit" disabled={!words.trim()}>{say("filmWatch")}</button>
  </form>} />;
}
