import { useState } from 'react';

import { formatMessage, t, type MessageKey, type SupportedLocale } from '../lib/locales';
import { LINE_REACTIONS, type LineReactionKind } from '../lib/line-reactions';
import { Face } from './Face';

/**
 * ═══ ONE PRESS SAYS WHAT THEY FELT (founder, 2026-12-29: "user should be able to react
 * to these top of minds"; "so reacting is so easy") ═══
 *
 * Five faces curve under WAKA like a smile, at every size: no menu, no second press. Pressed,
 * one is lit where it stands and the others go quiet; WAKA's body answers and says what it
 * will do. The lit one takes it back, and any other takes its place. NOTHING MOVES (2026-12-30):
 * it had gone to the bubble's corner, which made the bubble hold something that was not said.
 *
 * WAKA'S OWN FACES (`Face`), where they had been the phone's emoji. The name is what is kept
 * and what is read aloud (`lib/line-reactions`).
 */
export const FELT: Record<LineReactionKind, { word: MessageKey; says: MessageKey }> = {
  moved: { word: 'feelMoved', says: 'feelMovedSays' },
  me: { word: 'feelMe', says: 'feelMeSays' },
  try: { word: 'feelTry', says: 'feelTrySays' },
  think: { word: 'feelThink', says: 'feelThinkSays' },
  no: { word: 'feelNo', says: 'feelNoSays' },
};

/** `felt`: the one that stands. `words`: named under each, until they have pressed one on two different days. `unheard`: a press would not arrive. */
export function FeelFive({ felt = null, onFeel, locale, words, unheard }: { felt?: LineReactionKind | null; onFeel: (kind: LineReactionKind | null) => void; locale: SupportedLocale; words?: boolean; unheard?: boolean }) {
  const [played, setPlayed] = useState<{ kind: LineReactionKind; n: number } | null>(null);
  return <span className="waka-feel" role="group" aria-label={t(locale, 'feelGroup')} data-felt={felt ?? undefined}>
    {LINE_REACTIONS.map(kind => { const word = t(locale, FELT[kind].word), on = felt === kind;
      return <button key={kind} type="button" className="waka-feel-one" data-feel={kind} aria-pressed={on} aria-label={word} title={on && !unheard ? formatMessage(locale, 'feelTakeBack', { word }) : word} disabled={unheard}
        onClick={() => { if (!on) setPlayed(was => ({ kind, n: (was?.n ?? 0) + 1 })); onFeel(on ? null : kind); }}>
        <Face of={kind} play={played?.kind === kind ? played.n : 0} />{words && !felt ? <small aria-hidden="true">{word}</small> : null}
      </button>; })}
  </span>;
}
