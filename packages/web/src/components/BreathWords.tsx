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
const ENDS = /[,.;:!?，。、！？…]$/;

/** The sentence cut into phrases: after punctuation, or every few words. */
export function phrases(text: string): string[] {
  const words = text.match(/\S+\s*/g);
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

export function BreathWords({ text }: { text: string }) {
  const parts = phrases(text);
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
  return <span key={text} role="text" lang={lang}>{parts.map((part, at) => (
    <span key={at} className="jar-bubble-ph" style={{ ["--ph" as string]: at }}>{part}</span>
  ))}</span>;
}
