/* The personal list shows the statement. A press opens it where it stands, over the saves it rests on. */
import { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

import { DialogSurface } from "./DialogSurface";
import { useNativeBack } from "./SurfaceHeader";
import { BackChevron } from "./BackChevron";
import { ReadingPausedNotice } from "./ReadingPausedNotice";
import { useReadingPaused } from "../lib/use-reading-paused";
import { PrinciplesGround, beingRow } from "./PrinciplesGround";
import { Companion, type CompanionHandle } from "./Companion";
import { TimelessSky } from "./TimelessSky";
import { CrossingCompanion, type CreatureSpot } from "./CrossingCompanion";
import { SETTLE_IN_MS } from "../character/walk";
import { readProfileText, writeProfileText } from "../lib/profile-storage";
import { fetchPrinciples, type ApiPrinciple } from "../lib/api";
import { formatMessage, t, type SupportedLocale } from "../lib/locales";
import { monthTag } from "../lib/words";
import { useOptionalAuth } from "../lib/auth-context";
import { BreathWords } from "./BreathWords";
import { PrincipleQuestion } from "./PrincipleQuestion";
import { principleSaves } from "./PrincipleEvidence";
import type { GroundSaveCard } from "./GroundSaves";
import { heldPrinciples, principleQuestion, principleVisitVersion, subscribePrincipleVisit } from "../lib/principle-question";
import { CREATURE_PRESENT } from "../character/sizes";

type Phase = "loading" | "ready" | "failed";

function heldSince(row: ApiPrinciple, locale: SupportedLocale): string | null {
  if (!row.heldSince) return null;
  const when = new Date(row.heldSince);
  return Number.isNaN(when.getTime()) ? null : monthTag(when.getTime(), locale);
}


/** How far a pull left on the page travels, in CSS px, before it is the walk home. */
const PULL_HOME = 56;
/**
 * The page holds the top three principles, never more. Founder, 2026-10-16:
 * "have max 3 principles only". Ranks past three are NOT deleted, only not
 * shown here — they stay in the ranked set and on each principle's own
 * surface ("fading never deletes"). No "more" control, by the founder's
 * explicit "max 3".
 */
const MAX_HELD = 3;

export function PrinciplesOverlay({ locale, profileId, name, title, whose = "own", onClose, onOpen, onShare, onNewSave, newSaveLabel, crossing = null, onCrossed, gesture = null, onAnswered, onOpenSave, saveCard, openId = null, editing = null, edit, under, latest = null }: {
  /** A save the asked sentence stands on was pressed: open that save. */
  onOpenSave?: (inspirationId: string) => void;
  /** What a save with no words of its own is drawn as (its picture, a link's title). */
  saveCard?: (inspirationId: string) => Pick<GroundSaveCard, "words" | "photoId"> | null;
  /** "Is this you?" was answered here: home holds the same question and must read again. */
  onAnswered?: () => void | Promise<void>;
  locale: SupportedLocale;
  profileId?: string | null;
  /** Attribution on retained agent cards. */
  name?: string;
  title: string;
  /** Whose principles these are — the bubble must not call an agent's
      principles yours. Chosen by Home the same way it chooses `title`. */
  whose?: "own" | "agent";
  /** The "<" on the bar line, Escape, the pull left and native back: one handler, Close to home. */
  onClose: () => void;
  /** The page's address, for the native back gestures. */
  gesture?: string | null;
  /** A press on a card: that one opens where it stands, or, open already, closes (null). */
  onOpen: (id: string | null) => void;
  /** The card that is open, by address (`/principles/:id`). */
  openId?: string | null;
  /** The card whose sentence is a field right now, and that field with its acts. */
  editing?: string | null;
  edit?: (row: ApiPrinciple) => ReactNode;
  /** What stands under an open sentence. `above` and `below` are the cards beside it here. */
  under?: (row: ApiPrinciple, above: string | null, below: string | null) => ReactNode;
  /** What home holds after an act on one of these (corrected, moved, refused). */
  latest?: ApiPrinciple[] | null;
  /** Opens the existing share artifact on an agent wall. */
  onShare?: (id: string) => void;
  onNewSave?: () => void;
  newSaveLabel?: string;
  /**
   * THE WALK FROM NOW, OR BACK TO IT — see `CrossingCompanion`. `home` is
   * where the world's creature stands; "in" walks there and then glides to
   * the page's creature, "out" glides from the page's creature home and
   * walks there. Absent when the page was reached from anywhere but Now.
   */
  crossing?: { going: "in" | "out"; home: CreatureSpot | null } | null;
  /** The walk finished; on the way out, the page may go. Names the crossing
      it finished, so Home lets go of that one and never of a newer crossing
      (the opposite way) that replaced it meanwhile. */
  /** `walked` is true only when a walk was drawn to its end: a crossing let
      go without one (no spot to walk from, a turn round) hands nothing back. */
  onCrossed?: (crossed: { going: "in" | "out"; home: CreatureSpot | null } | null, walked?: boolean) => void;
}): JSX.Element {
  const say = useCallback((key: Parameters<typeof t>[1]) => t(locale, key), [locale]);
  /* Android's back and iOS's edge swipe still close the page, now that no
     header carries them (code review, 2026-11-19). */
  useNativeBack(onClose, gesture);
  /* EVERY VISIBLE LINE SAYS WHOSE THESE ARE (review, 2026-10-16). With the
     title for screen readers only, the page's own words are the only
     attribution left, so on an agent's wall none of them may say "your". */
  const agent = whose === "agent";
  const readingPaused = useReadingPaused(!agent);
  /* Retry restarts a reading on the account: a person's call, not an agent session's. */
  const sessionType = useOptionalAuth()?.profile?.type;
  /* WHAT IS HELD, AND THE ONE QUESTION (founder, 2026-12-26). `all` is what
     the server sent; `rows` is what the person holds, which is all the list
     below ever shows. A sentence still asked of them stands above the list
     as the same question the creature asks on home, one at a time
     (`lib/principle-question.ts`); the others wait, unseen. Never on an
     agent's wall: nobody is there to ask. */
  const [all, setRows] = useState<ApiPrinciple[]>([]);
  useSyncExternalStore(subscribePrincipleVisit, principleVisitVersion);
  const asked = agent ? null : principleQuestion(all, profileId);
  /* SHOWN ONCE: after a yes the sentence stays in the bubble for the second
     answer ("I knew this" / "I hadn't seen this") and joins the list when
     that step ends, never both at once. */
  const rows = heldPrinciples(all).filter((row) => row.id !== asked?.id);
  /* THE OPEN ONE IS ALWAYS AMONG THE THREE: home's bubble and an old link
     reach one ranked past them, and then it takes the last seat. */
  const top = [...rows].sort((a, b) => a.rank - b.rank).slice(0, MAX_HELD);
  const open = openId ? rows.find((row) => row.id === openId) ?? null : null;
  const shown = open && !top.includes(open) ? [...top.slice(0, MAX_HELD - 1), open] : top;
  const gone = Boolean(openId) && !open;
  /**
   * THE FIRST ONE IS MET, ONCE.
   *
   * After a wait the page has made a point of, the first principle arriving
   * as the top row of an ordinary list would spend the whole build-up on
   * nothing. So the first time this device sees a held principle on this
   * profile after waiting for one, the creature says so in its bubble and
   * the card comes up in light. Once: the flag is written as soon as it has
   * been shown. Nothing is drawn OVER the page for it (2026-12-27, below).
   */
  const [arriving, setArriving] = useState(false);
  const arrivalScope = profileId ? { accountId: "p", profileId } : null;
  const [phase, setPhase] = useState<Phase>("loading");
  const mounted = useRef(true);
  /* THE PAGE'S CREATURE, ONE LOOKUP: whichever of its creatures is on screen
     (the waiting ground's, the first principle's, the held page's) fills
     this, and it answers both where its body is drawn and how to bring it to
     rest (`CompanionHandle`). */
  const creature = useRef<CompanionHandle | null>(null);
  const pageCreature = useCallback((): CreatureSpot | null => creature.current?.spot() ?? null, []);
  const pull = useRef<{ id: number; x: number; y: number } | null>(null);
  /* LATCHED. The walk in is decided once, on arrival; the walk out arrives
     later, as a new prop on a page that is already up. The sky reads the
     same object for the whole stay, so finishing a walk never restarts it. */
  const [walk, setWalk] = useState(() => (crossing?.home ? { ...crossing, from: crossing.home } : null));
  const [walking, setWalking] = useState(walk !== null);
  /* THE PAGE CREATURE'S LIGHT COMES UP ONCE, AS THE WALK IN HANDS IT OVER,
     and the class goes with the settle: a creature laid out later (the
     principles arriving, the seats filling) is not lit up again. */
  const [lightIn, setLightIn] = useState(false);
  useEffect(() => {
    if (!lightIn) return undefined;
    const done = window.setTimeout(() => setLightIn(false), SETTLE_IN_MS);
    return () => window.clearTimeout(done);
  }, [lightIn]);
  /** Which crossing the walk on screen is for: what its end lets go of. */
  const walkFor = useRef(crossing);
  /** A walk home was turned round before the creature left the page: the
      crossing that turned it round needs no walk of its own. */
  const stayed = useRef(false);
  /* THE WAITING GROUND KEEPS THE CREATURE WHERE HOME HAD IT (founder,
     2026-11-26). With principles to show, the list needs the room, so the
     creature still rises to its place above them. */
  const staysHome = () => !document.querySelector(".waka-page--timeless .waka-principles");
  const [heldAt, setHeldAt] = useState<{ dx: number; dy: number; scale: number } | null>(null);
  const heldAtRef = useRef(heldAt); heldAtRef.current = heldAt;
  useEffect(() => {
    /* Turned round on the way home: walk back in from where the world's
       creature stands, as a new walk (review, 2026-10-15). */
    if (crossing?.going === "in" && walking && walk?.going === "out" && crossing.home) {
      walkFor.current = crossing;
      setWalk({ ...crossing, from: crossing.home });
      setWalking(true);
      return;
    }
    /* Turned round before it ever left: it is already where this crossing
       would bring it, so this one is over as it stands. */
    if (crossing?.going === "in" && !walking && stayed.current) {
      stayed.current = false;
      onCrossed?.(crossing);
      return;
    }
    if (crossing?.going !== "out") return;
    stayed.current = false;
    /* Turned back mid-walk: the creature has not reached the page's spot
       yet, so it walks home from where the world left it. */
    /* Held where home had it (the waiting ground), it walks home from that
       very spot and size: no shrink and grow before the walk (founder,
       2026-11-27: "why does the character become smaller and bigger and
       then move? ... don't do that"). */
    const fromHome = (walking && walk?.going === "in") || Boolean(heldAtRef.current);
    /* Where the body was when the walk was asked for: the fallback if the
       creature that was asked to land is replaced before it answers. */
    const asked = pageCreature();
    const leave = () => {
      const from = fromHome ? crossing.home : pageCreature() ?? asked;
      if (!crossing.home || !from) { onCrossed?.(crossing); return; }
      walkFor.current = crossing;
      setWalk({ ...crossing, from });
      setWalking(true);
    };
    /* MID-MOVE, IT LANDS FIRST, ON EVERY PATH. A press may have the page's
       creature in the middle of a move (`Companion`); the walking body is
       drawn at rest, so the page's eases to rest (a quarter second at most,
       at once when it is already still) and the walk starts from there. The
       waiting ground's creature, held where home had it, lands too. */
    let pending = true;
    const page = creature.current;
    const landed = () => { if (!pending) return; pending = false; leave(); };
    if (page) page.settle(landed); else landed();
    return () => {
      if (!pending) return;
      /* TURNED ROUND (or gone) BEFORE IT LANDED. No walk began, so the
         creature never left the page: the crossing is over as it stands, and
         Home's crossing state is let go rather than left waiting on a walk
         that will not come (it gates the back gesture). */
      pending = false;
      stayed.current = true;
      /* This crossing, by name: if Home has already put a newer one in its
         place, that one is not let go. */
      onCrossed?.(crossing);
    };
    /* once, when the walk out is asked for */
  }, [crossing?.going]);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /* `quiet`: read again after an answer, with the page standing as it is. */
  const load = useCallback(async (quiet = false) => {
    if (!quiet) setPhase("loading");
    try {
      const held = await fetchPrinciples(profileId ? { profile: profileId, proposed: true } : { proposed: true });
      if (!mounted.current) return;
      setRows(held ?? []);
      setPhase("ready");
      if (held.length > 0 && arrivalScope) {
        let met = "1";
        try { met = readProfileText(arrivalScope, "principles:met"); } catch { /* treat as met */ }
        /* "waiting" is written by this page when it opens on an empty
           ground (the branch below). Only a person who
           actually waited is greeted; somebody whose principles were there
           the first time they opened the page has nothing to be met. */
        if (met === "waiting") setArriving(true);
        try { writeProfileText(arrivalScope, "principles:met", "1"); } catch { /* once is best-effort */ }
      } else if (held.length === 0 && arrivalScope) {
        try { writeProfileText(arrivalScope, "principles:met", "waiting"); } catch { /* best-effort */ }
      }
    } catch {
      if (!mounted.current) return;
      setPhase("failed");
    }
  }, [profileId]);

  useEffect(() => {
    void load();
  }, [load]);
  /* An act on an open card is home's (`latest`); what it did shows here. */
  useEffect(() => { if (latest) setRows(latest); }, [latest]);
  /* Opened near the foot of a phone, what it opens on is under the way back. */
  const opened = useRef<HTMLLIElement>(null);
  useEffect(() => { if (open && phase === "ready") opened.current?.scrollIntoView?.({ block: "nearest", behavior: "auto" }); }, [open?.id, phase]);

  /* ═══ THE WAY HOME IS THE ONE "<", WHERE EVERY PAGE HAS IT (2026-12-26) ═══
     Founder, the whole-flow walk: "Placement should also optimize for
     simplicity and beauty and consistent across entire experience." Every
     other page leaves by the chevron at the left end of the bar line
     (`BackChevron`, 2026-12-06: "should we use < button for all"); this
     page alone left by a star beside the creature, which on a phone stood
     in a different place on each of its three states. REPLACED: "there
     should be the same star on the left to go back" (2026-11-19) and
     "remove < and bring back the star" (2026-11-26). The star keeps its
     one meaning, on home: the door to this page. No header row comes back
     with it (2026-11-19): only the foot, beside the page's column and not
     inside it, because the column fades and clips at its own edge. Gone while the creature walks
     either way; Escape and the pull left work throughout. */
  const wayHome = walking ? null : (
    <div className="waka-surface-foot" data-jar-chrome="1" data-jar-interactive="1"
      onKeyDown={event => { if (event.key === "Escape" && !event.defaultPrevented) { event.preventDefault(); onClose(); } }}>
      <div className="waka-bar-line">
        <BackChevron locale={locale} className="waka-surface-back" kind="close" label={say("worldBackHome")} onBack={onClose} />
      </div>
    </div>
  );
  const askedSaves = asked ? principleSaves(asked, saveCard) : [];
  return (
    <div className={`waka-page waka-page--timeless${walking && walk ? ` waka-page--crossing waka-page--crossing-${walk.going}` : ""}${lightIn ? " waka-page--crossed" : ""}`}>
      {/* TIME PASSING, ONCE, AS YOU ARRIVE — see `TimelessSky`. While the
          creature walks, the sky is what moves past it. */}
      <TimelessSky travel={walk ? { dir: walk.going === "in" ? 1 : -1, going: walk.going } : null} />
      {walking && walk ? (
        <CrossingCompanion
          /* A reversal is a new walk, not the old one continuing. */
          key={walk.going}
          from={walk.from}
          to={walk.going === "in" ? pageCreature : walk.home}
          dir={walk.going === "in" ? 1 : -1}
          going={walk.going}
          stay={staysHome}
          onDone={() => {
            /* Where it stayed, the page's own creature takes over at that
               spot and size, so nothing jumps at the hand over. */
            if (walk.going === "in" && staysHome()) {
              const page = pageCreature();
              if (page) setHeldAt({ dx: walk.from.x - page.x, dy: walk.from.y - page.y, scale: walk.from.size / page.size });
            }
            setWalking(false);
            if (walk.going === "in") setLightIn(true);
            onCrossed?.(walkFor.current, true);
          }}
        />
      ) : null}
      {/* A PAGE, NOT A DIALOG — `modal={false}`. Founder, on this surface by
          name: "how do we even need the close button for inspiration and
          chat? It's supposed to just be moving around. I mean for principles
          too. There's no reason for there to be an X button when we're just
          moving across the pages." The ✕ went on that ruling, and the dock
          took over as the way out — but the markup still said modal, so the
          keyboard lost the exit the mouse kept. A surface that gave up its
          own close control cannot also trap Tab; that combination is the
          only one where there is no way out at all. */}
      <DialogSurface
        className="waka-over waka-over--principles"
        aria-label={title}
        modal={false}
        onClose={onClose}
        /* A PULL LEFT WALKS HOME — the mirror of the pull right that came
           here (founder, 2026-10-15: Principles is reached by dragging, not
           by a tab). Only from the page itself, never from a control, so a
           drag that starts on a button or a field is that control's own. */
        onPointerDown={event => {
          const target = event.target instanceof Element ? event.target : null;
          if (target?.closest('button, a, input, textarea, select, [role="slider"], [data-jar-interactive]')) return;
          pull.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
        }}
        onPointerUp={event => {
          const start = pull.current;
          pull.current = null;
          if (!start || start.id !== event.pointerId) return;
          const dx = event.clientX - start.x, dy = event.clientY - start.y;
          /* A drag that left text selected was a selection — of a principle
             someone wanted to copy — not a pull home. */
          const selected = typeof window.getSelection === "function" && (window.getSelection()?.toString().length ?? 0) > 0;
          if (!selected && -dx >= PULL_HOME && Math.abs(dy) < -dx) onClose();
        }}
        onPointerCancel={() => { pull.current = null; }}
        >
        {/* The page's name, for a screen reader only: no header row (founder,
            2026-11-19), and the creature's bubble says it in words. */}
        <h2 className="sr-only">{title}</h2>
        {/* A PAUSED READING SAYS SO HERE TOO. Principles are written from
            the reading, so when the model stops answering this page waited
            forever in the creature's patient voice — "the ground is being
            laid" — over work nothing was doing. Own principles only: the
            retry restarts the session's own reading and cannot speak for an
            agent's. */}
        {!agent ? <ReadingPausedNotice state={readingPaused} locale={locale} className="waka-over-status" canRetry={sessionType !== "agent"} /> : null}
        {phase === "loading" ? (
          <p className="waka-over-status waka-over-empty" role="status">
            <span className="chat-thinking-dots" aria-hidden="true"><i /><i /><i /></span><span className="sr-only">{say("worldPrinciplesLoading")}</span>
          </p>
        ) : phase === "failed" ? (
          /* A PAGE WITH NOTHING ELSE ON IT says its trouble where an empty
             one speaks: the middle, Try again under it (2026-12-28). */
          <p className="waka-over-status waka-over-empty" role="alert">
            {say(agent ? "worldPrinciplesFailedAgent" : "worldPrinciplesFailed")}{" "}
            <button type="button" onClick={() => void load()}>{say("worldRetry")}</button>
          </p>
        ) : null}
        {/* AN ADDRESS WHOSE PRINCIPLE IS GONE says so, over what is held. */}
        {phase === "ready" && gone && asked?.id !== openId ? <p className="waka-over-status waka-held-gone" role="status">{say("worldPrincipleUnavailable")}</p> : null}
        {phase !== "ready" ? null : rows.length === 0 && !asked ? (
          /* THE WAIT IS THE GROUND BEING LAID — see `PrinciplesGround`. */
          <PrinciplesGround creature={creature} locale={locale} profileId={profileId} whose={whose} heldAt={heldAt} principleStatus={readingPaused.principleStatus}
            onNewSave={agent ? undefined : onNewSave} newSaveLabel={newSaveLabel} />
        ) : (
          /* ═══ ONE FORM (founder, 2026-12-27: "이것도 진짜 못생김..", "얘도
             못생김", "why not centered") ═══════════════════════════════════
             The first principle used to arrive on a screen of its own, drawn
             OVER this page: a veil that let the page show through at a fifth
             of its light, so the creature stood dim behind the label, the
             statement was read twice (large on the veil, small on the card
             under it), the answers lay across the card, and the veil, cut
             by the column's own mask, drew a dark stripe down the window.
             That was its resting state, not a frame of its motion.

             Now every state with something to show is this one group, on
             the page's centre line and in the bar's own column:

               the creature's bubble   only when it has something to say:
                                       the question ("Is this you?", the
                                       component home asks with), or, once,
                                       that the first principle is here;
               the creature            120, never under words;
               what is held            each statement once, in the middle
                                       of its card, the whole card the way
                                       in. Still no title over them
                                       (founder, 2026-10-16: "remove your
                                       principles text at the top").

             REPLACED: the first principle's reveal (insight goal, phase 5:
             the drifting saves, the large type, "That's me / Not quite"
             under a sentence already held), the question as a card, and the
             statement set at the card's left. */
          <div className="waka-principles">
            <div className="waka-ground-hero waka-ground-hero--ready waka-held-hero" style={{ ["--charge" as string]: 1, ...beingRow(CREATURE_PRESENT) }}>
              {asked ? (
                <div className="jar-char-bubble-body waka-ground-bubble waka-held-asks">
                  <PrincipleQuestion key={asked.id} row={asked} locale={locale} profileId={profileId} variant="bubble"
                    saves={askedSaves} onOpenSave={askedSaves.every(save => !save.id.startsWith("words:")) ? onOpenSave : undefined}
                    onAnswered={async () => { await Promise.all([load(true), onAnswered?.()]); }} />
                </div>
              ) : arriving && rows.length > 0 ? (
                <div className="jar-char-bubble-body waka-ground-bubble waka-held-first">
                  <span className="jar-char-bubble-reading" role="status"><BreathWords text={say(agent ? "worldPrinciplesFirstAgent" : "worldPrinciplesFirst")} /></span>
                </div>
              ) : null}
              <span className="waka-ground-being" data-crossing-target={CREATURE_PRESENT} style={{ ["--being" as string]: `${CREATURE_PRESENT + 2}px` }}><Companion size={CREATURE_PRESENT} handle={creature} /></span>
            </div>
            {rows.length > 0 ? <>
            <ul className="waka-held jar-principles-list" aria-label={title}>
              {/* THREE AT MOST, ONE ABOVE THE OTHER. Founder, 2026-10-16:
                  "have max 3 principles only. vertical list of three". The
                  rows are ranked, so the three are the top three.

                  AND ONE OF THEM OPENS WHERE IT STANDS (2026-12-28). It
                  opened on a second page: the same sentences again, every
                  one of them, with no creature and on another ground. */}
              {shown.map((row, index) => {
                const since = agent ? heldSince(row, locale) : null;
                const isOpen = row.id === open?.id, field = editing === row.id;
                return (
                  <li key={row.id} ref={isOpen ? opened : undefined} data-principle-id={row.id} data-expanded={isOpen || field}
                    className={`waka-held-card${arriving && index === 0 ? " waka-held-card--arriving" : ""}`}>
                    {field ? edit?.(row) : (
                      <button type="button" className="waka-held-open" aria-expanded={isOpen} onClick={() => onOpen(isOpen ? null : row.id)}>
                        <span className={`waka-held-words${row.state === "contested" ? " jar-values-value--contested" : ""}`}>{row.statement}</span>
                      </button>
                    )}
                    {isOpen && !field ? <div className="waka-held-under">{under?.(row, shown[index - 1]?.id ?? null, shown[index + 1]?.id ?? null)}</div> : null}
                    {agent && !isOpen ? (
                      <span className="waka-held-foot">
                        <span className="waka-held-proof">
                          {name ? <span className="waka-held-who">{name}</span> : null}
                          {since
                            ? formatMessage(locale, "worldPrincipleSince", { since })
                            : row.citedSignals.length > 0 ? say("worldPrincipleFromAgent") : null}
                        </span>
                        {onShare ? (
                          <button type="button" className="waka-held-share" onClick={() => onShare(row.id)}>
                            {say("worldSharePrinciple")}
                          </button>
                        ) : null}
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            </> : null}
          </div>
        )}
      </DialogSurface>
      {wayHome}
    </div>
  );
}

/* ═══ THE PRINCIPLES STAR (founder, 2026-11-28, choosing "8. Star with
   sparkles" of eight, then "i like star without the dots"; the cut
   asterisk before it was "so ugly and cut off") ═══ A plump five-point star
   with round, soft tips, the same body and ivory light as the creature.
   Whole, set in from the edge where the spark sat. Home wears it as the
   door to Principles; Principles itself leaves by the one "<" (2026-12-26). */
const STAR_POINTS = "12.00,5.30 14.35,9.66 19.23,10.55 15.80,14.14 16.47,19.05 12.00,16.90 7.53,19.05 8.20,14.14 4.77,10.55 9.65,9.66";

/** The star home wears as the door to Principles. The span around it holds the
    glow, a pre-blurred light whose opacity alone animates. */
export function PrinciplesAsterisk(): JSX.Element {
  const fill = `waka-star-${useId().replace(/:/g, "")}`;
  return (
    <span className="waka-principles-mark">
      <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <defs>
          <radialGradient id={fill} gradientUnits="userSpaceOnUse" cx="12" cy="10.6" r="9">
            <stop offset="0" stopColor="#fffdf8" />
            <stop offset="0.6" stopColor="#f2e9d9" />
            <stop offset="1" stopColor="#c9bfad" />
          </radialGradient>
        </defs>
        <g>
          <polygon points={STAR_POINTS} fill={`url(#${fill})`} stroke={`url(#${fill})`} strokeWidth="4.4" strokeLinejoin="round" />
        </g>
      </svg>
    </span>
  );
}
