/**
 * ═══ A SAVE IS ANSWERED BEFORE ANYTHING ELSE IS SAID (2026-12-31) ════════
 *
 * "내 얘기 같아요?" about an earlier save stood where "저장했어요" belongs: for all of the twenty seconds a save about a
 * death was being read, and for a moment after "나 진짜 죽고 싶어". From the press on Save until that save has its own
 * answer, home says of it, and nothing made of earlier ones: no first line, no dot, and a press of WAKA goes nowhere.
 * Then the rest comes back on its dots, or, if the save was hard, home is still (`lib/still-days`) with nothing between.
 *
 * ANSWERED: WAKA has looked (`kept-lines`), and where the words hurt the server has also said since whether these are
 * still days. One that waits for the network has said so, and a press goes past it, unless its words hurt; and past
 * pictures coming in, which can take minutes and are then said over the bar.
 */
import { useRef } from 'react';

export function useSaveFirst(owner: string, now: { /** Pressed, and not in yet. */ sending: boolean; /** "Waiting to be sent" is what stands. */ saysWaiting: boolean; /** Pictures or files of theirs are coming in, or are being read. */ brings: boolean; /** Some of what waits hurts. */ hardWaits: boolean;
  /** Which of theirs WAKA still looks at (`beat`), or 0. */ unanswered: number; /** What was last saved hurts. */ hurts: boolean; /** Whether these are still days was asked, and is not heard yet. */ asks: boolean; still: boolean;
  /** "Saved" has yet to be said here, or one made just before home was opened is not looked for here yet (`lib/unread-save`). */ owed: boolean; /** The rest of home is back. */ released: () => void }) {
  const held = useRef({ owner, is: false, past: 0, pastBringing: false });
  if (held.current.owner !== owner) held.current = { owner, is: false, past: 0, pastBringing: false };
  if (!now.brings) held.current.pastBringing = false;
  const looks = now.unanswered > held.current.past, was = held.current.is, brings = now.brings && !held.current.pastBringing, only = (now.saysWaiting || brings) && !now.hardWaits && !now.sending && !looks;
  const is = !now.still && (now.sending || now.saysWaiting || brings || now.hardWaits || looks || now.owed || was && now.hurts && now.asks);
  held.current.is = is;
  /* What was kept back goes where it belongs, not behind what is read. */
  if (was && !is) now.released();
  return { holds: is, /** A press goes nowhere. */ stays: is && !only, /** They pressed on. */ goesPast: () => { held.current = { ...held.current, is: false, past: now.unanswered, pastBringing: now.brings }; } };
}
