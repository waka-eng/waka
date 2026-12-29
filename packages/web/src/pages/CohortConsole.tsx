/**
 * ═══ THE ORGANIZER'S CONSOLE (goal `the-week-comes-home`, task G1) ════════
 *
 * One page for the person who runs the week, at its own route, for the
 * organizer's seat only (anyone else is told so and shown nothing):
 *
 *   - make the cohort, and copy the link students join by;
 *   - enter and change the week's talks, on the cohort's clock;
 *   - see who joined and said yes to the notice, by name, with none of their
 *     words, and the counts the goal's gates read;
 *   - ask for pod proposals, read each one's trace (which cohort saves it
 *     read, the talks, the city), and approve (changing members or writing
 *     the pod's line), or reject.
 *
 * Gate (goal Phase 4c): the founder sets up the January schedule and reads
 * join and consent status without a database query.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";

import { BroadcastComposer } from "../components/BroadcastComposer";
import {
  createCohort, decidePodProposal, listCohortMoments, listMyCohorts, proposePods, readCohortRoster, readMeetingTotals, readPodReview, readReadingTotals, replaceCohortMoments, suggestMeetings, writePodSteps,
  type ApiCohortRoster, type ApiMeetingTotals, type ApiReadingTotals, type ApiPodProposal, type ApiPodReview,
} from "../lib/api/cohorts";
import {
  archiveCohortList, createCohortList, fetchCohortLists, publishCohortList, updateCohortList, type BroadcastAuthorApi,
} from "../lib/api/lists";
import { Door } from "../components/Door";
import { SurfaceHeader } from "../components/SurfaceHeader";
import { TalkRecording } from "../components/TalkRecording";
import { ApiError } from "../lib/api/http";
import { mayGoYet, useAgainByItself } from "../lib/again-by-itself";
import { keepTyped, readTyped, type TypedAnswer } from "../lib/typed-answers";
import { NotReached } from "../components/RequireAuth";
import { useAuth } from "../lib/auth-context";
import { formatMessage, readStoredLocale, t, type SupportedLocale } from "../lib/i18n";
import { textLang } from "../lib/text-lang";
import { instantOfWallTime, wallTimeIn } from "../lib/words";

interface TalkRow { id?: string; title: string; speaker: string; starts: string; ends: string; recording?: boolean }

/** The server said so. A network that failed says nothing about who they are. */
const saysNotOrganizer = (error: unknown) => error instanceof ApiError && (error.status === 403 || error.status === 404);
/** The rows as they were left, and the talks that were there when they were typed. */
function typedSchedule(kept: TypedAnswer | null): { rows: TalkRow[]; over: string[] } | null {
  try { const rows = JSON.parse(kept?.text ?? "null") as TalkRow[] | null; return Array.isArray(rows) ? { rows, over: JSON.parse(kept?.over ?? "[]") as string[] } : null; } catch { return null; }
}

/** The gates' counts, said in words. A count with no words here is not shown. */
const COUNTS: Record<string, Parameters<typeof t>[1]> = {
  students: "consoleCountStudents",
  consented: "consoleCountConsented",
  podYes: "consoleCountPodYes",
  inPods: "consoleCountInPods",
  cohortSaves: "consoleCountCohortSaves",
  studentsWhoPlaced: "consoleCountStudentsWhoPlaced",
  minSaves: "consoleCountMinSaves",
  saves: "consoleCountSaves",
  readSaves: "consoleCountReadSaves",
  days: "consoleCountDays",
  keepers: "consoleCountKeepers",
  read: "consoleCountRead",
  answered: "consoleCountAnswered",
  true: "consoleCountTrue",
  partly: "consoleCountPartly",
  notTrue: "consoleCountNotTrue",
  knew: "consoleCountKnew",
  new: "consoleCountNew",
  eveningsRead: "consoleCountEveningsRead",
  eveningsSaid: "consoleCountEveningsSaid",
  eveningsTrue: "consoleCountEveningsTrue",
  eveningsPartly: "consoleCountEveningsPartly",
  eveningsNotTrue: "consoleCountEveningsNotTrue",
  suggested: "consoleCountSuggested",
  mutual: "consoleCountMutual",
  people: "consoleCountPeople",
};

/** What is counted only among students who saved `minSaves` or more. */
const AMONG_KEEPERS = new Set(["minSaves", "keepers", "read", "answered", "true", "partly", "notTrue", "knew", "new"]);

function Counts({ counts, locale, mark }: { counts: object; locale: SupportedLocale; mark?: string }) {
  return (
    <dl className="waka-console-counts" {...(mark ? { [mark]: "" } : {})}>
      {Object.entries(counts).flatMap(([name, value]) => COUNTS[name] ? [<div key={name}><dt>{t(locale, COUNTS[name])}</dt><dd>{value}</dd></div>] : [])}
    </dl>
  );
}

function PodProposal({ proposal, waiting, locale, onDecide }: {
  proposal: ApiPodProposal; waiting: ApiPodReview["waiting"]; locale: SupportedLocale;
  onDecide: (decision: { approve: boolean; line?: string | null; members?: string[] }) => Promise<void>;
}) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [members, setMembers] = useState(proposal.members);
  const [line, setLine] = useState(proposal.line ?? "");
  const read = new Map(proposal.trace.members.map((m) => [m.profileId, m]));
  const decided = proposal.status !== "proposed";
  return (
    <li className="waka-console-pod" data-proposal={proposal.id} data-status={proposal.status}>
      <ul className="waka-console-list">
        {members.map((person) => (
          <li key={person.profileId} className="waka-console-row">
            <span lang={textLang(person.name)}>{person.name}</span>
            {person.city ? <span className="waka-cohort-saver" lang={textLang(person.city)}>{person.city}</span> : null}
            <span className="waka-cohort-saver" data-read>{say("consoleRead")} {read.get(person.profileId)?.cohortSaves.length ?? 0}</span>
            {decided ? null : (
              <button type="button" className="waka-console-button" data-act="take-member-out"
                onClick={() => setMembers((now) => now.filter((m) => m.profileId !== person.profileId))}>{say("consoleRemoveMember")}</button>
            )}
          </li>
        ))}
      </ul>
      {proposal.why?.words.length ? (
        <div className="waka-console-why" data-why>
          <span className="waka-became-what">{say("consoleWhy")}</span>
          <p className="waka-cohort-saver" data-why-words>{proposal.why.words.map((word) => <span key={word} lang={textLang(word)}>{word}</span>)}</p>
          <ul className="waka-console-list">
            {proposal.why.saves.map((row) => (
              <li key={row.inspirationId} data-why-save lang={textLang(row.text)}>{row.text}<span className="waka-cohort-saver"> · {proposal.members.find((m) => m.profileId === row.profileId)?.name ?? ""}</span></li>
            ))}
          </ul>
        </div>
      ) : null}
      {decided ? (
        <p className="waka-cohort-saver" data-decided>{say(proposal.status === "approved" ? "consoleApproved" : "consoleRejected")}{proposal.line ? ` · ${proposal.line}` : ""}</p>
      ) : (
        <>
          {waiting.length ? (
            <div className="waka-console-row">
              {waiting.filter((person) => !members.some((m) => m.profileId === person.profileId)).map((person) => (
                <button key={person.profileId} type="button" className="waka-console-button" data-act="add-member" lang={textLang(person.name)}
                  onClick={() => setMembers((now) => [...now, person])}>{say("consoleAddMember")} {person.name}</button>
              ))}
            </div>
          ) : null}
          <input className="field-input" value={line} maxLength={200} aria-label={say("consoleLine")} placeholder={say("consoleLine")} lang={textLang(line)}
            onChange={(event) => setLine(event.target.value)} />
          <div className="waka-console-row">
            <button type="button" className="waka-console-button" data-act="approve"
              onClick={() => void onDecide({ approve: true, line: line.trim() || null, members: members.map((m) => m.profileId) })}>{say("consoleApprove")}</button>
            <button type="button" className="waka-console-button" data-act="reject" onClick={() => void onDecide({ approve: false })}>{say("consoleReject")}</button>
          </div>
        </>
      )}
    </li>
  );
}

export default function CohortConsole() {
  const { profile, account } = useAuth();
  const navigate = useNavigate();
  const locale: SupportedLocale = profile?.preferredLocale ?? readStoredLocale();
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  /* THE WAY OUT (audit COH-03, 2026-12-27): the page had none. It is the
     product's one way back, on the bar's line at the foot. */
  const head = <SurfaceHeader locale={locale} back={{ kind: "close", onBack: () => navigate("/") }} />;
  const [state, setState] = useState<"asking" | "none" | "not-organizer" | "unreached" | "in">("asking");
  const [owned, setOwned] = useState<Array<{ id: string; name: string; timezone: string }>>([]);
  const [makingAnother, setMakingAnother] = useState(false);
  const [cohortId, setCohortId] = useState<string | null>(null);
  const [roster, setRoster] = useState<ApiCohortRoster | null>(null);
  const [meetings, setMeetings] = useState<ApiMeetingTotals | null>(null);
  const [meetSaid, setMeetSaid] = useState<"" | "none" | "failed">("");
  const [copied, setCopied] = useState<"" | "yes" | "no">("");
  const [readings, setReadings] = useState<ApiReadingTotals | null>(null);
  const [review, setReview] = useState<ApiPodReview | null>(null);
  const [talks, setTalks] = useState<TalkRow[]>([]);
  const [said, setSaid] = useState<"" | "saved" | "held" | "not-saved" | "again">("")
  const [makeAgain, setMakeAgain] = useState(false);
  const [unsaved, setUnsaved] = useState(false);;
  const [podSaid, setPodSaid] = useState(false);
  const [stepSaid, setStepSaid] = useState<"" | "asked" | "none">("");
  const [makeError, setMakeError] = useState(false);
  const [made, setMade] = useState({ name: "", timezone: "Asia/Seoul" });
  const loadSeq = useRef(0);
  const selectedOwned = owned.find((item) => item.id === cohortId) ?? null;
  const timezone = roster?.timezone || selectedOwned?.timezone || "Asia/Seoul";
  const activeName = roster?.name || selectedOwned?.name || say("consoleTitle");
  const broadcastApi = useMemo<BroadcastAuthorApi | null>(() => {
    if (!cohortId) return null;
    return {
      list: (signal) => fetchCohortLists(cohortId, signal),
      create: (input) => createCohortList(cohortId, input),
      update: (listId, input) => updateCohortList(cohortId, listId, input),
      publish: (listId, expectedRevision) => publishCohortList(cohortId, listId, expectedRevision),
      archive: (listId, expectedRevision) => archiveCohortList(cohortId, listId, expectedRevision),
    };
  }, [cohortId]);
  const savedMoments = useMemo(
    () => talks.filter((talk): talk is TalkRow & { id: string } => Boolean(talk.id)).map((talk) => ({ id: talk.id, title: talk.title })),
    [talks],
  );

  /* THE SCHEDULE AS TYPED IS KEPT ON THIS DEVICE until it is saved
     (2026-12-29): leaving the page lost it without a word. */
  const accountId = account?.id, profileId = profile?.id;
  const scope = useMemo(() => (accountId && profileId ? { accountId, profileId } : null), [accountId, profileId]);
  const load = useCallback(async (id: string, clearFirst = false) => {
    const seq = ++loadSeq.current;
    if (clearFirst) {
      setRoster(null);
      setReview(null);
      setMeetings(null);
      setReadings(null);
      setTalks([]);
    }
    const [read, pods, moments] = await Promise.all([readCohortRoster(id), readPodReview(id), listCohortMoments(id)]);
    if (loadSeq.current !== seq) return;
    setRoster(read);
    setReview(pods);
    const zone = read.timezone || "Asia/Seoul";
    const saved: TalkRow[] = moments.map((m) => ({ id: m.id, title: m.title, speaker: m.speaker ?? "", starts: wallTimeIn(Date.parse(m.startsAt), zone), ends: wallTimeIn(Date.parse(m.endsAt), zone), recording: m.recording }));
    const typed = typedSchedule(readTyped(scope, `schedule:${id}`));
    /* A talk another organizer added since stands beside them; one taken out since is a new one if it is saved here. */
    setTalks(typed ? [...typed.rows.map(({ id: was, ...row }) => { const now = saved.find((one) => one.id === was); return now ? { ...row, id: was, recording: now.recording } : row; }), ...saved.filter((one) => !typed.over.includes(one.id!))] : saved);
    setUnsaved(Boolean(typed)); there.current = saved.map((one) => one.id!);
    const [meetTotals, readTotals] = await Promise.all([
      readMeetingTotals(id).catch(() => null),
      readReadingTotals(id).catch(() => null),
    ]);
    if (loadSeq.current !== seq) return;
    setMeetings(meetTotals);
    setReadings(readTotals);
  }, [scope]);
  const there = useRef<string[]>([]);
  const change = (next: (now: TalkRow[]) => TalkRow[]) => {
    const rows = next(talks);
    setTalks(rows); setSaid(""); setUnsaved(true);
    keepTyped(scope, `schedule:${cohortId}`, { text: JSON.stringify(rows), over: JSON.stringify(there.current) });
  };

  const notAdmin = account?.isAdmin === false;
  const ask = useCallback(async () => {
    if (notAdmin) { setState("not-organizer"); return; }
    try {
      const cohorts = await listMyCohorts();
      const mine = cohorts.filter((cohort) => cohort.role === "owner");
      if (!mine.length) { setState(cohorts.length ? "not-organizer" : "none"); return; }
      setOwned(mine);
      setCohortId(mine[0]!.id);
      await load(mine[0]!.id); setState("in");
    } catch (error) { setState(saysNotOrganizer(error) ? "not-organizer" : "unreached"); }
  }, [notAdmin, load]);
  useEffect(() => { void ask(); }, [ask]);
  useAgainByItself(state === "unreached", ask);

  const selectOwned = async (id: string) => {
    setCohortId(id);
    setMakingAnother(false);
    setMakeError(false);
    setMakeAgain(false);
    setSaid(""); setCopied(""); setMeetSaid(""); setPodSaid(false); setStepSaid("");
    await load(id, true);
  };

  const make = async () => {
    setMakeError(false);
    setMakeAgain(false);
    try {
      const { cohort } = await createCohort(made.name.trim(), made.timezone.trim());
      setOwned((prev) => [...prev.filter((item) => item.id !== cohort.id), { id: cohort.id, name: cohort.name, timezone: cohort.timezone }]);
      setMade({ name: "", timezone: made.timezone.trim() || "Asia/Seoul" });
      setMakingAnother(false);
      setCohortId(cohort.id); setState("in"); await load(cohort.id, true);
    } catch (error) {
      if (state === "in") {
        setMakeError(true);
      } else if (saysNotOrganizer(error)) {
        setState("not-organizer");
      } else {
        setMakeAgain(true);
      }
    }
  };
  /* A talk is sent only whole: a title, and a start before its end on the
     cohort's clock. Anything less is not sent, and the schedule is not
     saved, rather than a blank title quietly removing a talk. Removing is
     its own press. */
  const keepSchedule = async () => {
    if (!cohortId) return;
    const moments = talks.map((talk) => ({
      ...(talk.id ? { id: talk.id } : {}), title: talk.title.trim(), speaker: talk.speaker.trim() || null,
      starts: instantOfWallTime(talk.starts, timezone), ends: instantOfWallTime(talk.ends, timezone),
    }));
    if (moments.some((m) => !m.title || !Number.isFinite(m.starts) || !Number.isFinite(m.ends) || m.ends <= m.starts)) { setSaid("not-saved"); return; }
    try {
      await replaceCohortMoments(cohortId, moments.map(({ starts, ends, ...m }) => ({ ...m, startsAt: new Date(starts).toISOString(), endsAt: new Date(ends).toISOString() })));
      keepTyped(scope, `schedule:${cohortId}`, null); setUnsaved(false); setSaid("saved");
    } catch (error) { setSaid(mayGoYet(error) ? "again" : error instanceof ApiError && error.status === 409 ? "held" : "not-saved"); return; }
    await load(cohortId).catch(() => undefined);
  };
  const edit = (at: number, typed: Partial<TalkRow>) => change((now) => now.map((talk, i) => (i === at ? { ...talk, ...typed } : talk)));
  const decide = async (proposalId: string, decision: { approve: boolean; line?: string | null; members?: string[] }) => {
    if (!cohortId) return;
    try { setReview(await decidePodProposal(cohortId, proposalId, decision)); setRoster(await readCohortRoster(cohortId)); setPodSaid(false); }
    catch { setPodSaid(true); /* the proposal stays as it was, and says so */ }
  };

  if (state === "asking") return <main className="waka-page waka-console" data-console data-held-scroller>{head}</main>;
  if (state === "unreached") return <NotReached askAgain={ask} />;
  /* NOT THE ORGANIZER: a page with one thing to say stands on the one
     skeleton (`Door`). It was a 13px line at the top of an empty page. */
  if (state === "not-organizer") return (
    <Door lang={locale === "ko-KR" ? "ko" : "en"} say={{ key: "not-organizer", line: say("consoleNotOrganizer") }}
      act={<Link to="/" className="onb-peb onb-peb--lit" data-act="go-home">{say("cohortJoinContinue")}</Link>} />
  );
  if (state === "none") {
    return (
      <main className="waka-page waka-console" data-console data-held-scroller>
        {head}
        <h1 className="waka-console-title">{say("consoleMake")}</h1>
        <input className="field-input" value={made.name} aria-label={say("consoleName")} placeholder={say("consoleName")} lang={textLang(made.name)}
          onChange={(event) => setMade({ ...made, name: event.target.value })} />
        <input className="field-input" value={made.timezone} aria-label={say("consoleTimezone")} placeholder={say("consoleTimezone")}
          onChange={(event) => setMade({ ...made, timezone: event.target.value })} />
        <button type="button" className="waka-console-button" data-act="make" disabled={!made.name.trim()} onClick={() => void make()}>{say("consoleMake")}</button>
        {makeAgain ? <p className="waka-cohort-saver" role="status">{say("worldPressAgain")}</p> : null}
      </main>
    );
  }
  const link = roster?.joinCode ? `${window.location.origin}/join/${roster.joinCode}` : "";
  return (
    <main className="waka-page waka-console" data-console data-held-scroller>
      {head}
      <div className="waka-console-row" data-cohort-switcher>
        {owned.length > 1 ? (
          <select
            className="field-input"
            aria-label={say("consoleSwitchCohort")}
            data-act="switch-cohort"
            value={cohortId ?? owned[0]!.id}
            onChange={(event) => void selectOwned(event.target.value)}
          >
            {owned.map((item) => (
              <option key={item.id} value={item.id}>{item.name}</option>
            ))}
          </select>
        ) : (
          <h1 className="waka-console-title" lang={textLang(activeName)}>{activeName}</h1>
        )}
        <button type="button" className="waka-console-button" data-act="new-cohort" onClick={() => { setMakeError(false); setMakingAnother((v) => !v); }}>
          {say("consoleNewCohort")}
        </button>
      </div>
      {owned.length > 1 ? <h1 className="sr-only" lang={textLang(activeName)}>{activeName}</h1> : null}
      {makingAnother ? (
        <section className="waka-console-part" data-make-another>
          <span className="waka-became-what">{say("consoleMake")}</span>
          <input className="field-input" value={made.name} aria-label={say("consoleName")} placeholder={say("consoleName")} lang={textLang(made.name)}
            onChange={(event) => setMade({ ...made, name: event.target.value })} />
          <input className="field-input" value={made.timezone} aria-label={say("consoleTimezone")} placeholder={say("consoleTimezone")}
            onChange={(event) => setMade({ ...made, timezone: event.target.value })} />
          <button type="button" className="waka-console-button" data-act="make" disabled={!made.name.trim()} onClick={() => void make()}>{say("consoleMake")}</button>
          {makeError ? <p className="waka-bc-error" role="alert">{say("cohortJoinFailed")}</p> : null}
        </section>
      ) : null}
      {link ? (
        <section className="waka-console-part" data-link>
          <span className="waka-became-what">{say("consoleLink")}</span>
          <input className="field-input" readOnly value={link} aria-label={say("consoleLink")} onFocus={(event) => event.currentTarget.select()} />
          <div className="waka-console-row">
            <button type="button" className="waka-console-button" data-act="copy-link" onClick={() => void (async () => { await navigator.clipboard.writeText(link); setCopied("yes"); })().catch(() => setCopied("no"))}>{say("consoleLinkCopy")}</button>
            {copied ? <span className="waka-cohort-saver" role="status" data-copied>{say(copied === "yes" ? "consoleLinkCopied" : "consoleLinkCopyFailed")}</span> : null}
          </div>
        </section>
      ) : null}

      {cohortId && broadcastApi ? (
        <section data-broadcasts>
          <BroadcastComposer
            key={cohortId}
            locale={locale}
            api={broadcastApi}
            targetLabel={activeName}
            peopleCount={roster?.counts.students}
            storageId={`cohort:${cohortId}`}
            moments={savedMoments}
          />
        </section>
      ) : null}

      <section className="waka-console-part" data-schedule>
        <span className="waka-became-what">{say("consoleSchedule")} · {timezone}</span>
        {talks.map((talk, at) => (
          <div key={talk.id ?? `new-${at}`} className="waka-console-talk" data-talk>
            <input className="field-input" value={talk.title} aria-label={say("consoleTalkTitle")} placeholder={say("consoleTalkTitle")} lang={textLang(talk.title)}
              onChange={(event) => edit(at, { title: event.target.value })} />
            <input className="field-input" value={talk.speaker} aria-label={say("consoleSpeaker")} placeholder={say("consoleSpeaker")} lang={textLang(talk.speaker)}
              onChange={(event) => edit(at, { speaker: event.target.value })} />
            <input className="field-input" type="datetime-local" value={talk.starts} aria-label={say("consoleStarts")} onChange={(event) => edit(at, { starts: event.target.value })} />
            <input className="field-input" type="datetime-local" value={talk.ends} aria-label={say("consoleEnds")} onChange={(event) => edit(at, { ends: event.target.value })} />
            <div className="waka-console-row waka-console-talk-acts">
              {talk.id && cohortId ? <TalkRecording cohortId={cohortId} momentId={talk.id} there={Boolean(talk.recording)} starts={talk.starts} timezone={timezone} locale={locale} /> : null}
              <button type="button" className="waka-console-button" data-act="remove-talk" onClick={() => change((now) => now.filter((_, i) => i !== at))}>{say("consoleRemoveTalk")}</button>
            </div>
          </div>
        ))}
        <div className="waka-console-row">
          <button type="button" className="waka-console-button" data-act="add-talk"
            onClick={() => change((now) => {
              const from = instantOfWallTime(now.at(-1)?.ends ?? "", timezone);
              const starts = Number.isFinite(from) ? from : Date.now();
              return [...now, { title: "", speaker: "", starts: wallTimeIn(starts, timezone), ends: wallTimeIn(starts + 3_600_000, timezone) }];
            })}>{say("consoleAddTalk")}</button>
          <button type="button" className="waka-console-button" data-act="keep-schedule" onClick={() => void keepSchedule()}>{say("consoleSaveSchedule")}</button>
        </div>
        {said || unsaved ? <p className="waka-cohort-saver" role="status" data-schedule-said>{say(!said ? "consoleScheduleUnsaved" : said === "again" ? "worldPressAgain" : said === "saved" ? "consoleScheduleSaved" : said === "held" ? "consoleScheduleHeld" : "consoleScheduleNotSaved")}</p> : null}
      </section>

      {roster ? (
        <section className="waka-console-part" data-roster>
          <span className="waka-became-what">{say("consolePeople")}</span>
          {roster.people.some((person) => !person.organizer) ? null : <p className="waka-cohort-saver" data-nobody>{say("consolePeopleNone")}</p>}
          <ul className="waka-console-list">
            {roster.people.filter((person) => !person.organizer).map((person) => (
              <li key={person.profileId} className="waka-console-row" data-person>
                <span lang={textLang(person.name)}>{person.name}</span>
                {person.consent ? <span className="waka-cohort-saver" data-consented>{say("consoleConsented")}</span> : null}
                {person.podYes ? <span className="waka-cohort-saver" data-pod-yes>{say("consolePodYes")}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {roster ? (
        <section className="waka-console-part">
          <span className="waka-became-what">{say("consoleCounts")}</span>
          <Counts counts={roster.counts} locale={locale} mark="data-counts" />
        </section>
      ) : null}

      {readings ? (
        <section className="waka-console-part" data-reading-totals>
          <span className="waka-became-what">{say("consoleReadings")}</span>
          {/* A row of zeros read as "nobody answered" when nobody could be
              counted yet: a five-person day (2026-12-28). */}
          {readings.keepers > 0 ? <Counts counts={readings} locale={locale} /> : (<>
            <Counts counts={Object.fromEntries(Object.entries(readings).filter(([name]) => !AMONG_KEEPERS.has(name)))} locale={locale} />
            <p className="waka-cohort-saver" data-uncounted>{formatMessage(locale, "consoleReadingsUncounted", { count: readings.minSaves })}</p>
          </>)}
        </section>
      ) : null}

      {roster ? (
        <section className="waka-console-part" data-meetings>
          <span className="waka-became-what">{say("consoleMeetings")}</span>
          <button type="button" className="waka-console-button" data-act="suggest-meetings" onClick={() => void (async () => { if (cohortId) { const round = await suggestMeetings(cohortId); setMeetings(round.totals); setMeetSaid(round.suggested === 0 ? "none" : ""); } })().catch(() => setMeetSaid("failed"))}>{say("consoleMeetSuggest")}</button>
          {meetSaid ? <p className="waka-cohort-saver" role="status" data-meet-said>{say(meetSaid === "none" ? "consoleMeetNone" : "consoleMeetNotChanged")}</p> : null}
          {meetings ? (
            <Counts counts={meetings} locale={locale} mark="data-meeting-totals" />
          ) : null}
        </section>
      ) : null}

      {review ? (
        <section className="waka-console-part" data-pods>
          <span className="waka-became-what">{say("consolePods")}</span>
          <button type="button" className="waka-console-button" data-act="propose" onClick={() => void (async () => { if (cohortId) { setReview(await proposePods(cohortId)); setPodSaid(false); } })().catch(() => setPodSaid(true))}>{say("consolePropose")}</button>
          {podSaid ? <p className="waka-cohort-saver" role="status" data-pod-said>{say("consolePodNotChanged")}</p> : null}
          <button type="button" className="waka-console-button" data-act="write-steps" onClick={() => void (async () => { if (cohortId) { const made = await writePodSteps(cohortId); setStepSaid(made.asked ? "asked" : "none"); } })().catch(() => setStepSaid("none"))}>{say("consoleStepsWrite")}</button>
          {stepSaid ? <p className="waka-cohort-saver" role="status" data-steps-said>{say(stepSaid === "asked" ? "consoleStepsAsked" : "consoleStepsNone")}</p> : null}
          <ul className="waka-console-list">
            {review.proposals.filter((p) => p.status !== "rejected").map((proposal) => (
              <PodProposal key={`${proposal.id}-${proposal.status}`} proposal={proposal} waiting={review.waiting} locale={locale} onDecide={(decision) => decide(proposal.id, decision)} />
            ))}
          </ul>
          {review.waiting.length ? (
            <>
              <span className="waka-became-what">{say("consoleWaiting")}</span>
              <ul className="waka-console-list" data-waiting>
                {review.waiting.map((person) => <li key={person.profileId} lang={textLang(person.name)}>{person.name}</li>)}
              </ul>
            </>
          ) : null}
        </section>
      ) : null}
    </main>
  );
}
