/**
 * `/together/c/:groupId/t/:momentId` — One talk, one page.
 *
 * Answers one question: what happened in this talk?
 * - Live talk: note field + shared lists linked to this talk + what you saved
 *   + what others made public, with `<` and `[photo | mic]` in the bottom bar.
 * - Past/upcoming talk: `<` alone via `SurfaceHeader` (no save bar), note only
 *   when something was written in it, shared lists, and classmates' public saves.
 * - A photo or a voice note taken from this page stands here for the one who took
 *   it, during the talk and after (2026-12-30): a line they typed did, and those
 *   were gone from the page they were pressed on.
 * - Preserves visibility re-read, auto-retry on network trouble, waiting presses,
 *   and never repeating lines already lit in the note.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { useAgainByItself } from "../lib/again-by-itself";
import { ApiError } from "../lib/api/http";
import {
  listCohortSaves,
  readCohortAfter,
  type ApiCohortAfter,
  type ApiCohortMoment,
  type ApiCohortSave,
  type ApiWhoElsePerson,
} from "../lib/api/cohorts";
import type { ApiReaderBroadcastListSummary } from "../lib/api/lists";
import type { BarPress } from "../lib/bar-handoff";
import { keepPress, keyOf, pressKept, useKeptPresses, useSendsKeptPresses } from "../lib/cohort-placement";
import { dictationAvailable } from "../lib/use-dictation";
import { t, type SupportedLocale } from "../lib/i18n";
import { linkWords } from "../lib/link-words";
import type { ProfileStorageScope } from "../lib/profile-storage";
import { programPlaceHref, programPlaceState } from "../lib/program-days";
import { textLang } from "../lib/text-lang";
import { supportedRecordingType } from "../lib/use-audio-recording";
import { isOn } from "../lib/week-moment";
import { dateWords, dayIn, timeIn } from "../lib/words";
import { HomeBar } from "./HomeBar";
import { MomentNote } from "./MomentNote";
import { PublicChoice } from "./PublicChoice";
import { SavedPhoto } from "./SavedPhoto";
import { SurfaceHeader } from "./SurfaceHeader";
import { WhoElse } from "./WhoElse";
import { WorkingLights } from "./WorkingLights";

const KINDS = { image: "cohortPhoto", link: "cohortLink", audio: "cohortVoice" } as const;
const MORE_AFTER = 3;

/** A cohort save's words. A raw address shows its site and path quietly. */
export function SaveWords({ text, empty }: { text: string; empty: string }): JSX.Element {
  const address = /^https?:\/\/\S+$/i.test(text.trim()) ? linkWords({ original: text.trim(), fallback: text.trim() }) : null;
  if (!address) return <p className="waka-cohort-save-words" lang={textLang(text)}>{text || empty}</p>;
  return (
    <p className="waka-cohort-save-words" data-address={text.trim()}>
      {address.title}
      {address.where ? <span className="waka-cohort-save-where"> {address.where}</span> : null}
    </p>
  );
}

interface SeenTalk {
  saves: ApiCohortSave[];
  after: ApiCohortAfter | null;
  waiting?: boolean;
  unread?: boolean;
}

interface MineHere {
  id: string;
  text: string;
  empty: string;
  photoId?: string | null;
  quote?: string | null;
  quoteKo?: string | null;
  alsoBy: ApiWhoElsePerson[];
  inCohort: boolean;
}

const holds = ({ saves, after }: SeenTalk) => Boolean(saves.length || after?.mine.length || after?.others.length);

function PressSaid({ said, locale }: { said: Parameters<typeof t>[1] | null; locale: SupportedLocale }) {
  return said ? <p className="waka-cohort-saver" role="status" data-press-waits>{t(locale, said)}</p> : null;
}

function formatListDate(iso: string, locale: SupportedLocale): string {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? dateWords(ms, Date.now(), locale) : "";
}

type CohortTalkProps = {
  scope?: ProfileStorageScope;
  cohortId: string;
  cohortName?: string;
  moment: ApiCohortMoment;
  timezone: string;
  locale: SupportedLocale;
  lists?: ApiReaderBroadcastListSummary[];
  fromPath?: string;
  autoFocusNote?: boolean;
  onBack: () => void;
  onHandToHome?: (press: BarPress) => void;
};

/** Never reuse private session rows or a note across account, profile, group or moment. */
export function CohortTalk(props: CohortTalkProps): JSX.Element {
  const key = JSON.stringify([props.scope?.accountId, props.scope?.profileId, props.cohortId, props.moment.id]);
  return <CohortTalkBody key={key} {...props} />;
}

function CohortTalkBody({
  scope,
  cohortId,
  cohortName,
  moment,
  timezone,
  locale,
  lists = [],
  fromPath,
  autoFocusNote = false,
  onBack,
  onHandToHome,
}: CohortTalkProps): JSX.Element {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const now = Date.now();
  const isLive = isOn(moment, now);
  const started = Date.parse(moment.startsAt) <= now;
  const when = `${dayIn(Date.parse(moment.startsAt), timezone, locale)} ${timeIn(Date.parse(moment.startsAt), timezone, locale)}`;

  const [seen, setSeen] = useState<SeenTalk>({ saves: [], after: null, waiting: true });
  const [lineInCohort, setLineInCohort] = useState(false);
  const [lit, setLit] = useState<readonly string[]>([]);
  const [out, setOut] = useState<readonly string[]>([]);
  const [into, setInto] = useState<readonly string[]>([]);
  const [all, setAll] = useState(false);
  const about = (id: string) => ({ what: "save", groupId: cohortId, id } as const);
  const placing = useKeptPresses(scope, ({ press: one, now }) => {
    if (now !== "landed" || one.what !== "save" || one.groupId !== cohortId) return;
    setOut((was) => (one.in ? was.filter((id) => id !== one.id) : [...was, one.id]));
    setInto((was) => (one.in ? [...was, one.id] : was.filter((id) => id !== one.id)));
  });
  useSendsKeptPresses(scope);
  const goingIn = (id: string) => {
    const kept = scope ? pressKept(scope, keyOf(about(id))) : null;
    return kept?.what === "save" && kept.in;
  };

  /* A visibility return, a retry or a note receipt can overlap. Abort the
   * preceding read and only land the latest one, even when an adapter ignores
   * the abort signal. An authorization refusal clears both sources. */
  const reading = useRef<AbortController | null>(null);
  const alive = useRef(true);
  const look = useCallback(async (): Promise<void> => {
    if (!alive.current) return;
    reading.current?.abort();
    const controller = new AbortController(); reading.current = controller;
    let unread = false, refused = false;
    const none = <T,>(nothing: T) => (reason: unknown) => {
      unread = true;
      if (reason instanceof ApiError && [401, 403, 404].includes(reason.status)) refused = true;
      return nothing;
    };
    const [saves, after] = await Promise.all([
      listCohortSaves(cohortId, moment.id, controller.signal).catch(none([] as ApiCohortSave[])),
      readCohortAfter(cohortId, moment.id, controller.signal).catch(none(null)),
    ]);
    if (!alive.current || controller.signal.aborted || reading.current !== controller) return;
    setSeen({ saves: refused ? [] : saves, after: refused ? null : after, ...(unread ? { unread } : {}) });
  }, [cohortId, moment.id]);

  useEffect(() => {
    alive.current = true;
    void look();
    return () => { alive.current = false; reading.current?.abort(); };
  }, [look]);

  /* Retry automatically when a hall could not answer the talk's saves. */
  useAgainByItself(Boolean(seen.unread), look);

  /* Re-read on visibility return so anything someone made private disappears. */
  useEffect(() => {
    const again = () => { if (!document.hidden) void look(); };
    document.addEventListener("visibilitychange", again);
    return () => document.removeEventListener("visibilitychange", again);
  }, [look]);

  /* Escape returns to the program page when focus is outside fields. */
  useEffect(() => {
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      if ((event.target as HTMLElement | null)?.closest?.("textarea, input, select")) return;
      onBack();
    };
    window.addEventListener("keydown", onEscape);
    return () => window.removeEventListener("keydown", onEscape);
  }, [onBack]);

  const setPublic = (inspirationId: string, to: boolean) => {
    if (!scope) return;
    void keepPress(scope, to ? { ...about(inspirationId), in: true, momentId: moment.id } : { ...about(inspirationId), in: false }).catch(() => undefined);
  };

  const others = seen.after?.ended ? seen.after.others : seen.saves.filter((save) => !save.mine);
  const placed = seen.saves.filter((save) => save.mine);
  const wordless = (kind: ApiCohortSave["kind"]) => say(kind ? KINDS[kind] : "worldSavePreviewNothing");
  const mine: MineHere[] = [
    ...(seen.after?.mine ?? []).map((mark): MineHere => ({
      id: mark.inspirationId,
      text: mark.text,
      empty: wordless(mark.kind ?? placed.find((save) => save.inspirationId === mark.inspirationId)?.kind ?? null),
      photoId: mark.photoId,
      quote: mark.quote,
      quoteKo: mark.quoteKo,
      alsoBy: mark.alsoBy,
      inCohort: goingIn(mark.inspirationId) || (!out.includes(mark.inspirationId) && (into.includes(mark.inspirationId) || placed.some((save) => save.inspirationId === mark.inspirationId))),
    })),
    ...placed
      .filter((save) => !seen.after?.mine.some((mark) => mark.inspirationId === save.inspirationId))
      .map((save): MineHere => ({
        id: save.inspirationId,
        text: save.text,
        empty: wordless(save.kind),
        alsoBy: [],
        inCohort: goingIn(save.inspirationId) || !out.includes(save.inspirationId),
      })),
  ].filter((one) => one.inCohort || out.includes(one.id) || one.quote || one.alsoBy.length || !lit.includes(one.id));

  const talkPath = fromPath ?? `/together/c/${cohortId}/t/${moment.id}`;
  const canSay = dictationAvailable() || Boolean(supportedRecordingType());

  return (
    <main className="waka-cohort-week" lang={locale === "ko-KR" ? "ko" : "en"} data-cohort-talk={moment.id} data-held-scroller>
      <div className="waka-week-column">
        {isLive && onHandToHome ? null : (
          <SurfaceHeader locale={locale} back={{ kind: "back", onBack }} gesture={talkPath} />
        )}

        <article className="waka-week-talk" data-moment={moment.id} data-opened>
          <p className="waka-cohort-when">
            {moment.removed ? say("weekTalkOff") : when}
            {!moment.removed && moment.speaker ? ` · ${moment.speaker}` : ""}
          </p>
          <h1 className="waka-week-title" lang={textLang(moment.title)}>
            {moment.title}
          </h1>

          <div className="waka-cohort-opened">
            {scope && started ? (
              <MomentNote
                key={moment.id}
                scope={scope}
                momentId={moment.id}
                groupId={cohortId}
                locale={locale}
                focus={autoFocusNote}
                inCohort={lineInCohort}
                onlyWritten={!isLive}
                onMarked={() => setLineInCohort(false)}
                onLanded={(inCohort) => {
                  if (inCohort) void look();
                }}
                onLit={setLit}
                beside={
                  <PublicChoice
                    on={lineInCohort}
                    onChange={setLineInCohort}
                    scope={scope}
                    locale={locale}
                    cohortId={cohortId}
                    cohortName={cohortName}
                  />
                }
              />
            ) : null}

            {lists.length > 0 ? (
              <div className="waka-week-part" data-talk-lists>
                <h2 className="waka-week-head">{say("togetherCohortListsHeading")}</h2>
                <div className="waka-together-feed">
                  {lists.map((item) => (
                    <Link
                      key={item.id}
                      to={programPlaceHref(item.id)}
                      state={scope ? programPlaceState(scope, talkPath) : undefined}
                      className="waka-together-card waka-together-card--compact"
                      data-list-summary={item.id}
                      data-unread={item.isNew ? "" : undefined}
                    >
                      <div className="waka-together-card-head">
                        <span className="waka-together-card-title" lang={textLang(item.title)}>
                          {item.title}
                        </span>
                        {item.isNew ? (
                          <span className="waka-door-dot" role="img" aria-label={say("togetherNewListLabel")} />
                        ) : null}
                      </div>
                      <span className="waka-together-card-meta">{formatListDate(item.publishedAt, locale)}</span>
                    </Link>
                  ))}
                </div>
              </div>
            ) : null}

            {seen.waiting ? (
              <p className="waka-cohort-saver" role="status" data-talk-waiting>
                <WorkingLights words={say("loading")} />
              </p>
            ) : null}

            {!seen.waiting && !holds(seen) && !isLive ? (
              <p className="waka-cohort-saver" data-talk-empty>
                {say(seen.unread ? "worldReadsItself" : "cohortTalkEmpty")}
              </p>
            ) : null}

            {mine.length > 0 ? (
              <div className="waka-week-part">
                <h2 className="waka-week-head">{say("cohortAfterMine")}</h2>
                <ul className="waka-cohort-saves" data-mine>
                  {mine.map((one) => (
                    <li key={one.id}>
                      {one.photoId ? <SavedPhoto small id={one.photoId} className="waka-list-photo" instead={one.empty} /> : null}
                      {one.photoId && !one.text ? <span className="sr-only">{one.empty}</span> : <SaveWords text={one.text} empty={one.empty} />}
                      {one.quote ? (
                        <div className="waka-cohort-quote" data-quote>
                          <span className="waka-cohort-saver">{say("cohortSpeakerSaid")}</span>
                          <p lang={textLang(one.quote)}>{one.quote}</p>
                          {one.quoteKo ? <p lang="ko">{one.quoteKo}</p> : null}
                        </div>
                      ) : null}
                      <WhoElse people={one.alsoBy} locale={locale} />
                      {scope ? (
                        <PublicChoice
                          on={one.inCohort}
                          onChange={(to) => setPublic(one.id, to)}
                          scope={scope}
                          locale={locale}
                          cohortId={cohortId}
                          cohortName={cohortName}
                        />
                      ) : null}
                      <PressSaid said={placing(keyOf(about(one.id)))} locale={locale} />
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {others.length > 0 ? (
              <div className="waka-week-part" data-others>
                <h2 className="waka-week-head">{say("cohortClassmatesKept")}</h2>
                <ul className="waka-cohort-saves">
                  {(all ? others : others.slice(0, MORE_AFTER)).map((save) => (
                    <li key={save.inspirationId}>
                      <span className="waka-cohort-saver" lang={textLang(save.saver.name)}>
                        {save.saver.name}
                      </span>
                      <SaveWords text={save.text} empty={wordless(save.kind)} />
                    </li>
                  ))}
                </ul>
                {others.length > MORE_AFTER && !all ? (
                  <button type="button" className="waka-back-act" data-act="more" onClick={() => setAll(true)}>
                    {say("worldMoreInspirations")}
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        </article>
      </div>

      {isLive && onHandToHome ? (
        <HomeBar
          locale={locale}
          back={{ label: say("worldGoBack"), onBack }}
          save={{
            onPhotos: (files) => onHandToHome({ kind: "photos", files, groupId: cohortId, momentId: moment.id }),
            onSay: () => onHandToHome({ kind: "say", groupId: cohortId, momentId: moment.id }),
            canSay,
          }}
        />
      ) : null}
    </main>
  );
}
