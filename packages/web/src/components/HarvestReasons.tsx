/**
 * "NOT IT" — AND, IF THE PERSON WANTS TO SAY, WHY NOT.
 *
 * Founder, 2026-10-15: "if I use the WAKA MCP, then the agent would derive
 * 'oh, this looks like inspiration, this looks important' ... so in here we
 * need more than a yes and a no. When the user says no, select why not."
 *
 * A reading WAKA made of you is answered with yes or no. A sentence a
 * collector picked out of your day is different: when it is wrong, it is
 * wrong for a REASON, and the reason is what lets tomorrow's pick be better.
 * Six reasons: five from the Harvest design, each one a different lesson
 * for the collector, and a sixth in the person's own words. "Cut wrong" is
 * not a no at all: it is a good thought with
 * a bad edge, so it opens the words to be fixed and kept. That is the one
 * place in the confirm loop where typing appears, and it is a correction,
 * which is the one kind of typing the loop allows.
 *
 * Every reason is optional. Skip is a full answer: the words go either way.
 *
 * Its file comes after home does (`home-pieces`).
 */
import { useEffect, useRef, useState } from "react";
import { takeCarriedFocus } from "./ClaimSlip";
import { HelpHere } from "./HelpHere";

import type { HarvestReason } from "../lib/api";
import { helpIn, orHeard, type Help } from "../lib/help-heard";
import { t, type SupportedLocale } from "../lib/locales";
import type { ProfileStorageScope } from "../lib/profile-storage";
import { keepTyped, readTyped, wordsDidNotGo } from "../lib/typed-answers";

/* Each reason with the one line that says what it means, both from the
   Harvest design — "남이 한 말이거나, AI가 한 말을 따라 한 거예요" and the rest. */
const REASONS: Array<{ value: HarvestReason; key: Parameters<typeof t>[1]; hint: Parameters<typeof t>[1] }> = [
  { value: "not_mine", key: "worldHarvestNotMine", hint: "worldHarvestNotMineHint" },
  { value: "already_kept", key: "worldHarvestAlreadyKept", hint: "worldHarvestAlreadyKeptHint" },
  { value: "private", key: "worldHarvestPrivate", hint: "worldHarvestPrivateHint" },
  { value: "trivial", key: "worldHarvestTrivial", hint: "worldHarvestTrivialHint" },
  { value: "miscut", key: "worldHarvestMiscut", hint: "worldHarvestMiscutHint" },
];

export function HarvestReasons({ id, text, scope, locale, busy, failed, onReason, onKeepFixed }: {
  /** The candidate being answered, and its sentence, so the person can see which one this is. */
  id: string;
  text: string;
  /** Whose device this is: what is typed here is kept under them until the server has it. */
  scope: ProfileStorageScope | null;
  locale: SupportedLocale;
  busy: boolean;
  failed: boolean;
  /** Let it go, with a reason or without one; `note` is the person's own
      reason, with `other`. Says whether the server has it. */
  onReason: (reason?: HarvestReason, note?: string) => Promise<boolean>;
  /** "Cut wrong", fixed: keep these words instead. Says whether the server has them. */
  onKeepFixed: (words: string) => Promise<boolean>;
}) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  /* THEIR WORDS OUTLIVE THIS PAGE (2026-12-31: a reload took them, and with a failed save the sentence too, which the
     server had let go of already). As they are typed they are on this device, with the sentence they answer, as other
     words that did not go are (`typed-answers`): this person's, for a week, gone at sign-out. Home's bar offers them
     (`wordsBack`). They go once the server has an answer, or on Cancel. */
  const [left] = useState(() => ({ why: readTyped(scope, `why:${id}`)?.text, fixed: readTyped(scope, `whyFixed:${id}`)?.text }));
  const hold = (kind: 'why' | 'whyFixed', typed: string) => {
    const about = `${kind}:${id}`; keepTyped(scope, about, typed.trim() ? { text: typed, over: text } : null); wordsDidNotGo(scope, about, typed);
  };
  const landed = (has: boolean) => { if (has) for (const kind of ['why', 'whyFixed']) if (readTyped(scope, `${kind}:${id}`)) keepTyped(scope, `${kind}:${id}`, null); };
  /* THE WAY TO SOMEBODY DOES NOT WAIT FOR THE SEND (2026-12-31): heard as it is pressed, and in what is given back here.
     It had none where the send failed. Once the page closes, home has it (`typedHelp`). */
  const [help, setHelp] = useState<Help | null>(() => helpIn(left.why ?? "", left.fixed ?? "")), [stood] = useState(help !== null);
  const hear = (typed: string) => { const now = helpIn(typed); if (now) setHelp((was) => orHeard(was, now)); };
  const answer = (reason?: HarvestReason, note?: string) => { if (note) { hold('why', note); hear(note); } void onReason(reason, note).then(landed); };
  /* Sent as it was, it is held too: the server has let go of the sentence. */
  const keepFixed = () => { hold('whyFixed', words.trim()); hear(words.trim()); void onKeepFixed(words.trim()).then(landed); };
  const [fixing, setFixing] = useState(left.fixed !== undefined);
  const [words, setWords] = useState(left.fixed ?? text);
  /* THEIR OWN ANSWER. Founder, 2026-10-15: "let user provide their own
     answers." The five reasons are guesses at the common cases; the sixth
     row opens a line to say it plainly. */
  const [own, setOwn] = useState<string | null>(left.fixed === undefined ? left.why ?? null : null);
  /* Answered from the keyboard, the list takes focus at its first reason. */
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (takeCarriedFocus()) list.current?.querySelector<HTMLButtonElement>("button")?.focus({ preventScroll: true });
  }, []);

  /* A LIST, NOT A WRAP OF WORDS. Founder, 2026-10-15, on the reasons
     flowing across two ragged lines: "maybe it should just be a list of
     buttons rather than kind of ugly shaped like this." One row per reason,
     each saying in a line what it means, so choosing is reading down a list
     rather than decoding a cloud of labels. */
  return (
    <div className="jar-pick jar-harvest-why" role="group" aria-label={say("worldHarvestWhyTitle")}>
      <p className="jar-pick-who jar-harvest-head">
        <span>{say("worldHarvestWhyTitle")}</span>
      </p>
      <p className="jar-harvest-quote">{text}</p>
      {own !== null ? (
        <>
          <label className="jar-harvest-fix">
            <span>{say("worldHarvestOtherLabel")}</span>
            <textarea rows={2} maxLength={280} value={own} disabled={busy} autoFocus
              placeholder={say("worldHarvestOtherPlaceholder")}
              onChange={(event) => { setOwn(event.target.value); hold('why', event.target.value); }} />
          </label>
          <p className="jar-harvest-acts">
            <button type="button" className="jar-harvest-act" disabled={busy} onClick={() => { setOwn(null); hold('why', ''); }}>
              {say("profileConnectionCancel")}
            </button>
            <button type="button" className="jar-harvest-act jar-harvest-act--keep" disabled={busy || !own.trim()} onClick={() => answer("other", own.trim())}>
              {say("worldHarvestOtherSend")}
            </button>
          </p>
        </>
      ) : fixing ? (
        <>
          <label className="jar-harvest-fix">
            <span>{say("worldHarvestFixLabel")}</span>
            <textarea rows={3} maxLength={2000} value={words} disabled={busy} onChange={(event) => { setWords(event.target.value); hold('whyFixed', event.target.value === text ? '' : event.target.value); }} />
          </label>
          <p className="jar-harvest-acts">
            <button type="button" className="jar-harvest-act" disabled={busy} onClick={() => answer("miscut")}>
              {say("worldHarvestLetGo")}
            </button>
            <button type="button" className="jar-harvest-act jar-harvest-act--keep" disabled={busy || !words.trim()} onClick={() => keepFixed()}>
              {say("worldHarvestKeepFixed")}
            </button>
          </p>
        </>
      ) : (
        <>
          <ul className="jar-harvest-list" ref={list}>
            {REASONS.map((reason) => (
              <li key={reason.value}>
                <button
                  type="button"
                  className="jar-harvest-row"
                  title={say(reason.hint)}
                  disabled={busy}
                  onClick={() => (reason.value === "miscut" ? setFixing(true) : answer(reason.value))}
                >
                  <span className="jar-harvest-row-text">
                    <span className="jar-harvest-row-label">{say(reason.key)}</span>
                    <span className="jar-harvest-row-hint">{say(reason.hint)}</span>
                  </span>
                  <svg viewBox="0 0 7 12" width="7" height="12" aria-hidden="true"><path d="M1 1l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </button>
              </li>
            ))}
            <li>
              <button type="button" className="jar-harvest-row" disabled={busy} onClick={() => setOwn("")}>
                <span className="jar-harvest-row-text">
                  <span className="jar-harvest-row-label">{say("worldHarvestOther")}</span>
                  <span className="jar-harvest-row-hint">{say("worldHarvestOtherHint")}</span>
                </span>
                <svg viewBox="0 0 7 12" width="7" height="12" aria-hidden="true"><path d="M1 1l5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
            </li>
          </ul>
          {/* SKIP IS A CARD ACT AT THE FOOT, not a second header (nav system):
              the page's one header is the "<" above the cards. */}
          <p className="jar-harvest-acts">
            <button type="button" className="jar-harvest-act jar-harvest-skip" disabled={busy} onClick={() => answer()}>
              {say("worldHarvestSkip")}
            </button>
          </p>
          <p className="jar-harvest-foot">{say("worldHarvestWhyHelps")}</p>
        </>
      )}
      {failed ? <p className="jar-harvest-failed" role="alert">{say("worldHarvestFailed")}</p> : null}
      {help ? <HelpHere help={help} stood={stood} locale={locale} /> : null}
    </div>
  );
}
