/**
 * ═══ THE WEEK, ON A PHONE (goal `the-week-comes-home`, task E1) ═══════════
 *
 * Open it during a talk and be typing at once: one field, focused; under it
 * the moment, filled in by the clock and changed with one tap; "In the
 * cohort", one toggle whose last choice is remembered for this profile, off
 * until chosen (ruling 1: a save is private unless put in, per save);
 * pictures from the library, several at once, or the camera. Save keeps it
 * on the phone first (`lib/week-outbox`) and sends it when it can: a save
 * made with no network arrives by itself.
 *
 * Only a cohort member reaches it. Anyone else, and everyone while
 * `WAKA_COHORTS` is off (the cohort door answers 404), is sent home.
 *
 * AFTER A SAVE (founder, 2026-12-26), two things: WAKA's line, and one thing
 * under it to follow (`SavedMoment`); from the third save, on the first day,
 * that is a reading of them. The note's own row steps aside while it stands.
 * It stays until they touch what they write in.
 *
 * ONE PAGE, ONE COMPOSER (2026-12-25). It was a stack of ten controls with
 * two tall boxes in it. During a talk the note IS the page; between talks
 * WAKA's creature holds it. Everything a save takes (words, pictures, voice,
 * Save) is one composer at the foot, on the keyboard while one is up. A
 * picture chosen is shown, and a press takes it out again.
 *
 * Three places and nothing else: Save (with the talk's note), Back to you
 * (`BackToYou`: what the last save became, who else, the reading; "Saved"
 * gives way to it), and the Cohort (`CohortPlace`).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate } from "react-router-dom";

import { BackToYou } from "../components/BackToYou";
import { CohortPlace } from "../components/CohortPlace";
import { Companion } from "../components/Companion";
import { HomeActionIcon } from "../components/HomeActionIcon";
import { MomentNote } from "../components/MomentNote";
import { SavedMoment } from "../components/SaveBecame";
import { getWhoElse, listCohortMoments, listMyCohorts, readTonightLine, weekReadingOffered, type ApiCohortMoment, type ApiWhoElsePerson } from "../lib/api/cohorts";
import { ApiError } from "../lib/api/http";
import { useAuth } from "../lib/auth-context";
import type { InspirationDraftMedia } from "../lib/inspiration-draft-store";
import { KEPT_STAY_MS, reactionLooks } from "../lib/kept-bubble";
import { readStoredLocale, t } from "../lib/i18n";
import { PHOTO_ACCEPT } from "../lib/inspiration-photo";
import { readProfileText, writeProfileText } from "../lib/profile-storage";
import { SHARE_SHORTCUT_URL } from "../lib/share-shortcut";
import { textLang } from "../lib/text-lang";
import { useAudioRecording } from "../lib/use-audio-recording";
import { keyboardUp, usePageFollowsKeyboard } from "../lib/use-page-follows-keyboard";
import { timeIn } from "../lib/words";
import { momentAt, nextMoment } from "../lib/week-moment";
import { enqueueWeekSaves, flushWeekOutbox, splitWeekPress, weekOutboxWaiting } from "../lib/week-outbox";
import { CREATURE_PRESENT } from "../character/sizes";

type Seat = { kind: "asking" } | { kind: "away" }
  | { kind: "in"; cohortId: string; timezone: string; moments: ApiCohortMoment[]; /** the talk on as the page opened, whose note takes the caret */ landsIn: string | null };

/** What will be saved with the words: a picture as itself, a voice by name. A press takes it out. */
function Picked({ file, label, onOut }: { file: File; label: string; onOut: () => void }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file.type.startsWith("image/")) return;
    const made = URL.createObjectURL(file);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [file]);
  return (
    <li>
      <button type="button" className="waka-week-picked" data-picked={file.name} aria-label={label} title={label} onClick={onOut}>
        {url ? <img src={url} alt="" /> : <HomeActionIcon kind="record" />}
      </button>
    </li>
  );
}

export default function Week() {
  const { account, profile } = useAuth();
  const locale = profile?.preferredLocale ?? readStoredLocale();
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const accountId = account?.id, profileId = profile?.id;
  const scope = useMemo(() => (accountId && profileId ? { accountId, profileId } : null), [accountId, profileId]);
  const [seat, setSeat] = useState<Seat>({ kind: "asking" });
  const [text, setText] = useState("");
  const [pictures, setPictures] = useState<File[]>([]);
  const [momentId, setMomentId] = useState<string | null>(null);
  const [inCohort, setInCohort] = useState(false);
  const [waiting, setWaiting] = useState(false);
  /** `id` once it is on the server; `stands` once there is something in it to
      follow; `on` when they went on writing before there was. */
  const [saved, setSaved] = useState<{ at: number; people: ApiWhoElsePerson[]; id?: string; offered?: boolean; stands?: boolean; on?: boolean } | null>(null);
  const [readNow, setReadNow] = useState(false);
  /** Tonight's line, waiting under Back to you: its place is lit until it is looked at. */
  const [waitingLine, setWaitingLine] = useState<string | null>(null);
  const [lastSaveId, setLastSaveId] = useState<string | null>(null);
  const [place, setPlace] = useState<"save" | "back" | "cohort">("save");
  const field = useRef<HTMLTextAreaElement>(null);
  const page = useRef<HTMLElement>(null);
  /* The voice joins the save like a picture does; the save is still one press. */
  const voice = useAudioRecording((file) => { setPictures((current) => [...current, file]); });

  /* The seat is asked of the server; a dead hall answers nothing, so the
     last seat this phone saw is used until the network returns. Only a real
     answer (no cohort, or the flag off) sends the student away. */
  useEffect(() => {
    if (!profileId || !scope) return;
    const controller = new AbortController();
    const seated = (cohort: { id: string; timezone?: string | null }, moments: ApiCohortMoment[]) => {
      const on = momentAt(moments, Date.now())?.id ?? null;
      setSeat({ kind: "in", cohortId: cohort.id, timezone: cohort.timezone || "Asia/Seoul", moments, landsIn: on });
      setMomentId(on);
    };
    /* ON VENUE WIFI THE WEEK DOES NOT WAIT (audit 2026-12-23 finding 14): a
       seat this phone has seen opens at once, and the network's answer
       follows. The talk chosen by the clock is set once; a later answer
       never moves what the student is looking at. */
    let early = false;
    try {
      const last = JSON.parse(readProfileText(scope, "weekSeat") || "null") as { id?: string; timezone?: string | null; moments?: ApiCohortMoment[] } | null;
      if (last?.id) { seated({ id: last.id, timezone: last.timezone ?? null }, Array.isArray(last.moments) ? last.moments : []); early = true; }
    } catch { /* no seat yet */ }
    const refreshed = (cohort: { id: string; timezone?: string | null }, moments: ApiCohortMoment[]) => {
      if (!early) { seated(cohort, moments); return; }
      setSeat((was) => ({ kind: "in", cohortId: cohort.id, timezone: cohort.timezone || "Asia/Seoul", moments, landsIn: was.kind === "in" && was.cohortId === cohort.id ? was.landsIn : momentAt(moments, Date.now())?.id ?? null }));
    };
    void (async () => {
      const [cohort] = await listMyCohorts(controller.signal);
      if (!cohort) { writeProfileText(scope, "weekSeat", ""); setSeat({ kind: "away" }); return; }
      const moments = await listCohortMoments(cohort.id, controller.signal).catch(() => [] as ApiCohortMoment[]);
      if (controller.signal.aborted) return;
      writeProfileText(scope, "weekSeat", JSON.stringify({ id: cohort.id, timezone: cohort.timezone, moments }));
      refreshed(cohort, moments);
    })().catch((error: unknown) => {
      if (controller.signal.aborted) return;
      const answered = error instanceof ApiError && error.status >= 400 && error.status < 500;
      let last: { id: string; timezone?: string | null; moments: ApiCohortMoment[] } | null = null;
      try { last = answered ? null : JSON.parse(readProfileText(scope, "weekSeat") ?? "null"); } catch { last = null; }
      if (answered) writeProfileText(scope, "weekSeat", "");
      if (early && !answered) return;
      if (last?.id) seated(last, Array.isArray(last.moments) ? last.moments : []); else setSeat({ kind: "away" });
    });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per profile
  }, [profileId, scope]);

  /* "Saved" stands for KEPT_STAY_MS, then goes. With a thread to pull it stays
     where it is until they go on: nothing leaves from under a finger. */
  useEffect(() => {
    if (!saved || saved.stands) return;
    const timer = window.setTimeout(() => setSaved((current) => (current?.at === saved.at ? null : current)), Math.max(0, KEPT_STAY_MS - (Date.now() - saved.at)));
    return () => window.clearTimeout(timer);
  }, [saved]);

  useEffect(() => {
    if (!scope) return;
    setLastSaveId(readProfileText(scope, "weekLastSave"));
  }, [scope]);

  /* Written at nine in the evening with nobody told (audit, 2026-12-26): a line
     they have not seen lights its place, on opening and on coming back. */
  const cohortHere = seat.kind === "in" ? seat.cohortId : null;
  useEffect(() => {
    if (!cohortHere || !scope) return;
    const look = () => {
      if (document.visibilityState === "hidden") return;
      void readTonightLine(cohortHere).then((line) => setWaitingLine(line && line.id !== readProfileText(scope, "weekLineSeen") ? line.id : null)).catch(() => undefined);
    };
    look();
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [cohortHere, scope]);

  /* Whatever waits is sent on opening, when the network returns, and when the page is shown again. */
  const flush = useCallback(async () => {
    if (!scope) return [];
    try {
      const landed = await flushWeekOutbox(scope);
      const last = landed[landed.length - 1];
      if (last) { writeProfileText(scope, "weekLastSave", last.id); setLastSaveId(last.id); }
      return landed;
    }
    catch { return []; }
    finally { setWaiting(weekOutboxWaiting(scope) > 0); }
  }, [scope]);
  useEffect(() => {
    if (seat.kind !== "in") return;
    void flush();
    const again = () => { if (document.visibilityState !== "hidden") void flush(); };
    window.addEventListener("online", again);
    document.addEventListener("visibilitychange", again);
    return () => { window.removeEventListener("online", again); document.removeEventListener("visibilitychange", again); };
  }, [seat.kind, flush]);

  /* Opening during a talk lands in its note; otherwise in the save field. */
  useEffect(() => { if (seat.kind === "in" && !seat.landsIn) field.current?.focus(); }, [seat]);

  /* The composer stands on the keyboard while one is up: iOS lays its keys
     over a page without making it shorter. */
  const here = seat.kind === "in";
  const follow = useCallback((viewport: VisualViewport) => {
    const node = page.current;
    if (!node) return;
    if (keyboardUp(viewport)) { node.style.setProperty("--week-height", `${viewport.height}px`); node.style.setProperty("--week-top", `${viewport.offsetTop}px`); }
    else { node.style.removeProperty("--week-height"); node.style.removeProperty("--week-top"); }
  }, []);
  usePageFollowsKeyboard(page, follow, here);

  if (!profile || seat.kind === "away") return seat.kind === "away" ? <Navigate to="/" replace /> : null;
  if (seat.kind === "asking") return null;

  const moment = seat.moments.find((row) => row.id === momentId) ?? null;
  const ready = Boolean(text.trim() || pictures.length);

  const keep = async () => {
    if (!scope || !ready) return;
    const media: InspirationDraftMedia[] = pictures.map((file) => ({ id: crypto.randomUUID(), type: file.type.startsWith("audio/") ? "audio" : "image", name: file.name, blob: file }));
    const placement = inCohort ? { groupId: seat.cohortId, momentId } : null;
    await enqueueWeekSaves(scope, splitWeekPress(text, media), placement);
    setText(""); setPictures([]); setInCohort(false);
    const at = Date.now();
    setSaved({ at, people: [] });
    field.current?.focus();
    const landed = await flush();
    const mine = landed[landed.length - 1];
    if (!mine) return;
    setSaved((current) => (current?.at === at ? { ...current, id: mine.id } : current));
    void weekReadingOffered(seat.cohortId).catch(() => false)
      .then((offered) => { if (offered) setSaved((current) => (current?.at === at ? { ...current, offered } : current)); });
    if (!placement) return;
    /* Who else, looked for while "Saved" stands: a save close in meaning is
       known only once its embedding is made, a few seconds after. */
    for (const wait of reactionLooks(false)) {
      if (Date.now() - at >= KEPT_STAY_MS) break;
      const people = await getWhoElse(mine.id).catch(() => [] as ApiWhoElsePerson[]);
      setSaved((current) => (current?.at === at ? { ...current, people } : current));
      if (people.length) break;
      await new Promise((resolve) => setTimeout(resolve, wait));
    }
  };

  const takeOut = (file: File) => setPictures((current) => current.filter((one) => one !== file));
  const toggle = (
    <label className="waka-phone-week-toggle">
      <input type="checkbox" data-act="in-cohort" checked={inCohort} onChange={(event) => {
        /* EVERY SAVE STARTS PRIVATE ("never default a save to visible",
           founder, 2026-12-26). The choice used to be remembered, so after
           one yes the next save started as visible. It is this save's only. */
        setInCohort(event.target.checked);
      }} />
      {say("weekInCohort")}
    </label>
  );

  return (
    <main ref={page} className={`waka-phone-week${place === "save" ? " waka-phone-week--save" : ""}`} lang={locale === "ko-KR" ? "ko" : "en"}
      onPointerDown={(event) => { if (saved?.stands && (event.target as HTMLElement).matches("textarea")) setSaved(null); }}
      onInput={(event) => {
        /* They went on: a thread already there makes way, one still coming
           does not arrive under what they are writing. Both wait in Back to you. */
        if (!saved || !(event.target as HTMLElement).matches("textarea")) return;
        setSaved((current) => (!current ? null : current.stands ? null : current.on ? current : { ...current, on: true }));
      }}>
      <nav className="waka-week-places" aria-label={say("weekPlaceCohort")}>
        {(["save", "back", "cohort"] as const).map((name) => (
          <button key={name} type="button" className="waka-week-place" data-place={name} aria-pressed={place === name} data-waiting-line={name === "back" && waitingLine ? "" : undefined}
            title={name === "back" && waitingLine ? say("backSomethingNew") : undefined} onClick={() => { setReadNow(false); setPlace(name); }}>
            {say(name === "save" ? "weekPlaceSave" : name === "back" ? "weekPlaceBack" : "weekPlaceCohort")}
          </button>
        ))}
      </nav>
      {place === "back" && scope ? <BackToYou scope={scope} locale={locale} lastSaveId={saved && !saved.id ? null : lastSaveId} cohortId={seat.cohortId} readNow={readNow}
        onSeen={(lineId) => { writeProfileText(scope, "weekLineSeen", lineId); setWaitingLine(null); }} /> : null}
      {place === "cohort" ? <CohortPlace cohortId={seat.cohortId} moments={seat.moments} timezone={seat.timezone} locale={locale} onLeft={() => setSeat({ kind: "away" })} /> : null}
      {place === "save" ? (<>
        {moment || nextMoment(seat.moments, null, Date.now()) ? (
          <button type="button" className="waka-phone-week-moment" data-act="moment" aria-pressed={Boolean(moment)}
            onClick={() => setMomentId(nextMoment(seat.moments, momentId, Date.now()))}>
            {moment ? <><span lang={textLang(moment.title)}>{moment.title}</span><span className="waka-phone-week-when"> · {timeIn(Date.parse(moment.startsAt), seat.timezone, locale)}</span></> : say("weekNoMoment")}
          </button>
        ) : null}
        {moment && scope
          ? <MomentNote key={moment.id} scope={scope} momentId={moment.id} locale={locale} focus={moment.id === seat.landsIn} inCohort={inCohort} beside={toggle} />
          : <div className="waka-week-still"><div className="waka-week-body"><Companion size={CREATURE_PRESENT} flareKey={saved?.at ?? 0} /></div></div>}
        {saved ? (
          <section className="waka-week-said" data-saved>
            {/* the line itself says it is saved; heard, it is still said */}
            <p className={saved.stands ? "sr-only" : "waka-became-what"} role="status">{say("weekSaved")}</p>
            {saved.id && !saved.on ? <SavedMoment key={saved.id} id={saved.id} profileId={scope?.profileId ?? null} locale={locale} people={saved.people}
              onRead={saved.offered ? () => { setReadNow(true); setPlace("back"); setSaved(null); } : undefined}
              onStands={() => setSaved((current) => (current ? { ...current, stands: true } : current))} /> : null}
          </section>
        ) : null}
        {waiting ? <p className="waka-phone-week-note" data-waiting role="status">{say("weekWaiting")}</p> : null}
        {(voice.error || voice.notice) ? <p className="waka-phone-week-note" role="status" data-voice-said>{say((voice.error || voice.notice) as Exclude<typeof voice.error, "">)}</p> : null}
        {moment ? null : <div className="waka-moment-note-row">{toggle}</div>}
        <div className="waka-week-composer">
          {pictures.length ? (
            <ul className="waka-week-pickeds" data-pictures>
              {pictures.map((file, at) => <Picked key={`${at}:${file.name}`} file={file} label={say("weekPictureOut").replace("{name}", file.name)} onOut={() => takeOut(file)} />)}
            </ul>
          ) : null}
          <textarea ref={field} className="waka-phone-week-field" value={text} rows={1} lang={textLang(text)}
            placeholder={say("weekPlaceholder")} aria-label={say("weekPlaceholder")}
            onChange={(event) => setText(event.target.value)}
            onPaste={(event) => {
              const pasted = Array.from(event.clipboardData?.files ?? []).filter((file) => file.type.startsWith("image/"));
              if (pasted.length) { event.preventDefault(); setPictures((current) => [...current, ...pasted]); }
            }} />
          <div className="waka-phone-week-row">
            <label className="waka-week-tool" data-act="pictures" title={say("weekPictures")}>
              <HomeActionIcon kind="photo" />
              <input type="file" className="sr-only" aria-label={say("weekPictures")} accept={PHOTO_ACCEPT} multiple onChange={(event) => { const chosen = Array.from(event.target.files ?? []); event.target.value = ""; setPictures((current) => [...current, ...chosen]); }} />
            </label>
            <label className="waka-week-tool" data-act="camera" title={say("weekCamera")}>
              <HomeActionIcon kind="camera" />
              <input type="file" className="sr-only" aria-label={say("weekCamera")} accept={PHOTO_ACCEPT} capture="environment" onChange={(event) => { const chosen = Array.from(event.target.files ?? []); event.target.value = ""; setPictures((current) => [...current, ...chosen]); }} />
            </label>
            <button type="button" className="waka-week-tool" data-act="voice" aria-pressed={voice.phase === "recording"}
              aria-label={say(voice.phase === "recording" ? "worldComposerStopRecording" : "worldComposerRecord")}
              title={say(voice.phase === "recording" ? "worldComposerStopRecording" : "worldComposerRecord")}
              disabled={voice.phase === "requesting" || voice.phase === "finishing"}
              onClick={() => void (voice.phase === "recording" ? voice.stop() : voice.start())}>
              <HomeActionIcon kind={voice.phase === "recording" ? "stop" : "record"} />
            </button>
            <button type="button" className="waka-week-save" data-act="save" disabled={!ready} onClick={() => void keep()}>{say("weekSave")}</button>
          </div>
        </div>
        {SHARE_SHORTCUT_URL ? <Link to="/share-setup" className="waka-phone-week-pick" data-act="share-setup">{say("shareSetupTitle")}</Link> : null}
      </>) : null}
    </main>
  );
}
