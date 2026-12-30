import { useEffect, useState, type CSSProperties } from "react";

import { comesIn, sayer, wasHeard } from "../lib/answer-comes";
import { together } from "../lib/held-words";
import { prefersStillness } from "../lib/motion";
import { textLang } from "../lib/text-lang";

/**
 * ═══ WORDS THAT COME INTO FOCUS PHRASE BY PHRASE (design "WAKA dreamy pass",
 * a. Home: the bubble as breath) ═══
 *
 * The bubble wells up from the creature and what it says comes into focus a
 * phrase at a time, a breath apart, the way something said arrives rather
 * than prints. The text is unchanged: the phrases are inline spans whose
 * text, joined, is exactly `text`, inside one span that is read as one sentence. The motion is the stylesheet's (`.jar-bubble-ph`), runs only
 * for what the person caused, and is off under reduced motion.
 */

/** At most this many phrases, so a long read does not take long to arrive. */
const MOST = 5;
/** Between two words of one phrase that stay on one line (`lib/held-words`). */
const HELD = "\u0001";
const ENDS = /[,.;:!?，。、！？…]$/;

/** The sentence cut into phrases: after punctuation, or every few words. */
export function phrases(text: string): string[] {
  const words = together(text, HELD).match(/\S+\s*/g)?.map(word => word.replaceAll(HELD, " "));
  if (!words || words.length < 3) return [text];
  const lead = text.match(/^\s*/)?.[0] ?? "";
  const size = Math.max(2, Math.ceil(words.length / MOST));
  const out: string[] = [];
  let group = "";
  let count = 0;
  for (const word of words) {
    group += word;
    count += 1;
    if (count >= size || (count >= 2 && ENDS.test(word.trim()))) {
      out.push(group);
      group = "";
      count = 0;
    }
  }
  if (group) out.push(group);
  while (out.length > MOST) {
    const last = out.pop()!;
    out[out.length - 1] += last;
  }
  out[0] = lead + out[0];
  return out;
}

/** A phrase with what leans on its neighbour in one box, so a line is not broken between "보여" and
    "주는" (2026-12-30). A box wider than the line still breaks inside. The text is unchanged. */
export function heldTogether(part: string) {
  const groups = together(part, HELD).split(/([ \n])/);
  return groups.every(one => !one.includes(HELD)) ? part
    : groups.map((one, at) => one.includes(HELD) ? <span key={at} className="waka-held-together">{one.replaceAll(HELD, " ")}</span> : one);
}

/** `comes`: it came by itself, and is said now, at the chat's own pace (`lib/answer-comes`), with nothing moving. */
export function BreathWords({ text, comes = false }: { text: string; comes?: boolean }) {
  const parts = phrases(text), voice = comes ? sayer(text) : null;
  /* KEYED BY THE WHOLE TEXT: a sentence that changes is new spans, never
     old spans holding new words half way through a motion. The motion
     itself runs only inside a breath (`.jar--breath-*`), so words that
     arrive on their own simply appear. */
  /* KOREAN KEEPS ITS WORDS IN ANY INTERFACE (founder, 2026-12-23: "어 /
     려워질" under `<html lang="en">`). What the creature says is often the
     person's own Korean, or WAKA's; tagged here, every bubble line is. */
  const lang = textLang(text);
  /* ONE SENTENCE TO THE EAR (2026-12-29). VoiceOver stops at every span, so a
     line was heard in up to five pieces, each its own swipe. `text` is the role
     that makes one stop of them; where it is not known it changes nothing. */
  return <span key={text} role="text" lang={lang} className={voice ? "waka-comes" : undefined}>{parts.map((part, at) => {
    const when = voice?.now(); voice?.say(part);
    return <span key={at} className={voice ? "jar-bubble-ph chat-piece" : "jar-bubble-ph"} data-at={when} style={{ ["--ph" as string]: at, ...(voice ? { ["--at" as string]: `${when}ms` } : {}) } as CSSProperties}>{heldTogether(part)}</span>;
  })}</span>;
}

/** A line that came by itself: a phrase at a time the first time, whole ever after (`comesIn`). `theirs`: the words of theirs it answers.
    `whole`: the way to somebody stands under it, and nothing over that is held back. */
export function ComesIn({ text, theirs = "", whole = false }: { text: string; theirs?: string; whole?: boolean }) {
  const [comes] = useState(() => !whole && comesIn(text, theirs, prefersStillness()));
  useEffect(() => { wasHeard(text); }, [text]);
  return <BreathWords text={text} comes={comes} />;
}
