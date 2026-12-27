/**
 * YOUR AGENT'S PICK: your own sentence, asked about in the creature's
 * bubble like every card of a sitting (`ClaimSlip`, 2026-12-27). What tells
 * it from a reading is what it is: a reading is the creature's sentence,
 * said; a pick is YOUR words, shown as a save is shown (the one save card),
 * under one quiet line saying where it was noticed.
 *
 * REPLACES (Law 5, 2026-12-27): the cool slip with pixel-stepped corners
 * and its second line above it, "WAKA noticed this in your work"
 * (2026-10-15). The line that names the tool already says it was noticed.
 */

import { GroundSaves } from "./GroundSaves";
import { ClaimSlip, type PickAnswer } from "./ClaimSlip";
import { t, type SupportedLocale } from "../lib/locales";

export type { PickAnswer };

export function AgentPick({ id, text, source, locale, later, failed, onAnswer, onLeft }: {
  id: string;
  /** The person's own words, verbatim. */
  text: string;
  /** Where it was picked from, one short line. */
  source: string;
  /** "Later", the quiet last answer. */
  later?: { label: string; onLater: () => void };
  /** Said in the card when the last one could not be saved and came back. */
  failed?: string;
  locale: SupportedLocale;
  onAnswer: (answer: PickAnswer) => void;
  onLeft: (answer: PickAnswer) => void;
}) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  return (
    <ClaimSlip
      id={id}
      tone="pick"
      label={text}
      labelKeep={say("worldHarvestKeep")}
      labelNot={say("worldHarvestNotIt")}
      later={later}
      said={failed}
      onAnswer={onAnswer}
      onLeft={onLeft}
      header={<span className="jar-char-bubble-of jar-pick-source">{source}</span>}
    >
      <span className="jar-pick-words"><GroundSaves saves={[{ id, words: text }]} locale={locale} whole /></span>
    </ClaimSlip>
  );
}
