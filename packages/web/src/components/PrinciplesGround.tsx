/**
 * Principles before the first one exists. The creature says where things
 * stand; this profile’s own patterns appear on a card as evidence arrives. An available pattern is a starting point, not a
 * guarantee that a principle is ready or will arrive at a particular time.
 *
 * Keep the shared companion and bubble. A person without patterns can add
 * an inspiration; an agent’s page explains its own memory without asking
 * the person to write into it. Generator drafts are never previewed here.
 */
import { useEffect, useState, type MutableRefObject, type ReactNode } from "react";

import { Companion, type CompanionHandle } from "./Companion";
import { REST_BLEED } from "../character/raster";
import { fetchSignals, type ApiPrincipleStatus, type ApiSignal } from "../lib/api";
import { formatMessage, t, type SupportedLocale } from "../lib/locales";
import { principleReviewMessage } from "../lib/principle-review-message";
import { readProfileText, writeProfileText } from "../lib/profile-storage";
import { numWords } from "../lib/words";
import { BreathWords } from "./BreathWords";

/** Maximum number of patterns shown on the card. Eligibility comes from the server. */
const GROUND_SEATS = 3;

type Phase = "loading" | "ready" | "failed";

/** The creature's row, for the star that stands level with it: `--being`
    is the body's box, and `--being-box` the box the creature takes in the
    row, its light's square: four times the drawn box (`.waka-companion` in
    `claims.css`), the drawn box being the body plus its nub bleed on each
    side (`Companion`). Layout arithmetic, never a measurement. */
export function beingRow(size: number, being: number): Record<string, string> {
  return { ["--being"]: `${being}px`, ["--being-box"]: `${(size + Math.ceil(size * REST_BLEED) * 2) * 4}px` };
}

export function PrinciplesGround({ homeMark = null, creature, locale, profileId, whose = "own", heldAt = null, principleStatus, onChat, onNewSave, newSaveLabel }: {
  /** The star home, stood in the creature's row (see `PrinciplesOverlay`). */
  homeMark?: ReactNode;
  /** Filled with the waiting creature's handle (see `PrinciplesOverlay`). */
  creature?: MutableRefObject<CompanionHandle | null>;
  locale: SupportedLocale;
  profileId?: string | null;
  /** Whose ground this is — an agent's wall must not say "you keep". */
  whose?: "own" | "agent";
  principleStatus?: ApiPrincipleStatus | null;
  /** A chat about what the creature just said. Founder, 2026-10-15: "make
      this also have the chat about it thing." */
  onChat?: (said: string) => void;
  onNewSave?: () => void;
  newSaveLabel?: string;
  /** How far, and at what scale, the creature is held to stay where it
      walked in (see `PrinciplesOverlay`); its bubble comes with it. */
  heldAt?: { dx: number; dy: number; scale: number } | null;
}) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const agent = whose === "agent";
  const [phase, setPhase] = useState<Phase>("loading");
  const [holding, setHolding] = useState<ApiSignal[]>([]);
  /* How many seats were lit at the last visit, read once before this visit
     writes its own count, so the difference is what arrived in between. */
  const [seenBefore] = useState<number | null>(() => {
    if (!profileId) return null;
    try {
      const raw = readProfileText({ accountId: "p", profileId }, "ground:lit");
      const seen = Number.parseInt(raw, 10);
      /* Nothing stored is a first visit, and on a first visit nothing is
         "new": every lit seat would flash, which explains nothing. */
      return raw === "" || !Number.isFinite(seen) ? null : seen;
    } catch {
      return null;
    }
  });

  /* Bumped by "Try again"; the read below is this effect running again. */
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let alive = true;
    setPhase("loading");
    const profile = profileId ? { profile: profileId } : {};
    void fetchSignals({ ...profile, status: "active", limit: 20 })
      .then((signals) => {
        if (!alive) return;
        /* The ones that have lasted longest first: they are the likeliest
           ground for the first principle. */
        const steady = signals
          .filter((row) => row.status === "active" && !row.dismissed && !row.unsupported)
          .sort((a, b) => b.evidenceCount - a.evidenceCount);
        setHolding(steady);
        setPhase("ready");
      })
      .catch(() => {
        if (alive) setPhase("failed");
      });
    return () => {
      alive = false;
    };
  }, [profileId, attempt]);

  const lit = Math.min(holding.length, GROUND_SEATS);

  useEffect(() => {
    if (phase !== "ready" || !profileId) return;
    try {
      writeProfileText({ accountId: "p", profileId }, "ground:lit", String(lit));
    } catch {
      /* The next visit simply will not know what is new. */
    }
  }, [phase, lit, profileId]);

  /* With no creature drawn yet, the star home heads the page on its own row
     (see `PrinciplesOverlay`). */
  const markRow = homeMark ? <div className="waka-principles-home-row">{homeMark}</div> : null;
  if (phase === "loading") {
    return <>{markRow}<p className="waka-over-status" role="status">{say("worldGroundLoading")}</p></>;
  }
  if (phase === "failed") {
    /* A FAILED READ SAYS IT FAILED. This used to fall back to "no principles
       yet" on the grounds that the sentence was still true — but it is true
       of an account with forty steady signals too, and printing it over a
       dead connection told that person their thinking had added up to
       nothing, with no way to find out otherwise. */
    return (
      <>
        {markRow}
        <p className="waka-over-status" role="alert">{say("worldGroundFailed")}</p>
        <button type="button" className="waka-over-retry" onClick={() => setAttempt((n) => n + 1)}>
          {say("worldRetry")}
        </button>
      </>
    );
  }

  const count = holding.length;
  /* THE CREATURE SAYS IT, IN ITS OWN VOICE. Founder, 2026-10-15: "the
     character should be a big part of it ... the character should give that
     feeling of an exciting anticipation." The state line became its speech:
     the same facts, said by the one who is waiting with you. */
  const readingMessage = principleReviewMessage(principleStatus);
  const readingLine = readingMessage ? say(readingMessage)
    : principleStatus?.eligible && principleStatus.phase === "ready" ? say("worldPrinciplesNoCandidate") : null;
  const line = readingLine ?? (count === 0
    ? say(agent ? "worldGroundNoneAgent" : "worldGroundNone")
    : count < GROUND_SEATS
      ? formatMessage(locale, agent ? "worldGroundSomeAgent" : "worldGroundSome", { count, countWords: numWords(count, locale) })
      : say(agent ? "worldGroundReadyAgent" : "worldGroundReady"));
  /* How lit the waiting is, 0 to 1. Light is the only meaning channel: the
     glow around the creature IS the progress, and nothing else measures it. */
  const charge = Math.min(count, GROUND_SEATS) / GROUND_SEATS;

  return (
    <section className="waka-ground" aria-label={say(agent ? "worldGroundLabelAgent" : "worldGroundLabel")}>
      <div
        className={`waka-ground-hero${count > 0 ? " waka-ground-hero--stirring" : ""}${count >= GROUND_SEATS ? " waka-ground-hero--ready" : ""}`}
        style={{ ["--charge" as string]: charge, ...beingRow(104, 106), ...(heldAt ? { translate: `${heldAt.dx}px ${heldAt.dy}px` } : {}) }}
      >
        {/* THE HOME SCREEN'S OWN BUBBLE. Founder, 2026-10-15, of this one
            beside the home screen's: "this also looks different. use exact
            same code ... for both character and the speech bubble." So it
            wears `.jar-char-bubble-body` — the same fill, grain, light and
            tail — and ends in the same foot row. */}
        <div className="jar-char-bubble-body waka-ground-bubble">
          <span className="jar-char-bubble-reading" role="status"><BreathWords text={line} /></span>
          {!agent && !readingLine && count < GROUND_SEATS && onNewSave ? (
            <span className="jar-char-bubble-acts">
              <button type="button" className="jar-char-bubble-act" onClick={onNewSave}>
                {newSaveLabel ?? say("worldBubbleActAdd")}
              </button>
            </span>
          ) : !agent && !readingLine && onChat ? (
            /* Not over a line about when the notes are read next: there is
               nothing in it to talk about (Law 1). */
            <span className="jar-char-bubble-acts">
              <button type="button" className="jar-char-bubble-act" onClick={() => onChat(line)}>
                {say("worldTalkAboutThis")}
              </button>
            </span>
          ) : null}
        </div>
        <span className="waka-ground-being" data-crossing-target="104" style={{ ["--being" as string]: "106px", ...(heldAt ? { scale: String(heldAt.scale) } : {}) }}>
          <Companion size={104} handle={creature} />
        </span>
        {homeMark}
      </div>
      {/* STRIPPED: the card's definition ("A principle is a guide…"), the
          how line ("When patterns repeat…") and the foot ("Your first
          principle"). The bubble already says it. Founder, 2026-11-12:
          "strip all unnecessary descriptive text across the experience". With
          nothing forming yet there is no card at all (founder, 2026-11-12:
          "dont show example principles"). */}
      {count === 0 ? null : (
        <div className={`waka-ground-card${count >= GROUND_SEATS ? " waka-ground-card--full" : ""}`}>
          <p className="waka-ground-label">{say("worldGroundPatterns")}</p>
          <ol className="waka-ground-seats">
            {Array.from({ length: GROUND_SEATS }, (_, index) => {
              const signal = holding[index];
              const fresh = signal && seenBefore !== null && index >= seenBefore;
              return (
                <li
                  key={signal?.id ?? `empty-${index}`}
                  className={`waka-ground-seat${signal ? " waka-ground-seat--held" : ""}${fresh ? " waka-ground-seat--new" : ""}`}
                  aria-hidden={signal ? undefined : true}
                >
                  {signal ? <span className="waka-ground-words">{signal.statement}</span> : <span className="waka-ground-empty" />}
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </section>
  );
}
