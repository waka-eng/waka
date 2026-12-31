/**
 * WHAT A RECORDING SAYS, under it on an opened inspiration (2026-12-29).
 *
 * WAKA had listened and written the words down, and an opened voice note was a
 * play button over nothing: the one saved thing that could not be read. It is
 * the row a picture's words have (`ReadWordsQuote`), open when the recording
 * is all there is, folded beside words they wrote themselves.
 *
 * A recording with no words to show says nothing here; it still plays.
 */
import { useEffect, useRef, useState } from 'react';

import { ApiError } from '../lib/api/http';
import { correctAttachmentTranscript, fetchAttachmentTranscript, type ApiAttachmentTranscript } from '../lib/api';
import type { SupportedLocale } from '../lib/locales';
import type { FixOutcome } from '../lib/use-image-words';
import { orStalled } from '../lib/or-stalled';
import { keepTyped, leftUnanswered, lineKey, onlyTyped, readTyped, useRefusedHere, wordsWent } from '../lib/typed-answers';
import { useTyper } from '../lib/use-typer';
import { ReadWordsQuote } from './ImageWords';

/** What their words put over a recording's are kept under: these words of this recording, of this inspiration. */
export const heardAbout = (row: ApiAttachmentTranscript) => `heard:${row.inspirationId}:${row.attachmentId}:${lineKey(row.effectiveText ?? '')}`;
/** Words put over some that say something else now answer nothing. */
export const onlyHeard = (scope: Parameters<typeof onlyTyped>[0], row: ApiAttachmentTranscript) => onlyTyped(scope, `heard:${row.inspirationId}:${row.attachmentId}:`, heardAbout(row));

const AGAIN_MS = 3000, MOST_ASKS = 20;

export function HeardWords({ id, locale, alone }: { id: string; locale: SupportedLocale;
  /** The recording is all of it: its words are the page's words. */
  alone: boolean }): JSX.Element | null {
  const [row, setRow] = useState<ApiAttachmentTranscript | null>(null), scope = useTyper(), alive = useRef(true), refusedHere = useRefusedHere(scope);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { if (row?.status === 'ready') onlyHeard(scope, row); }, [row, scope]);
  useEffect(() => {
    const control = new AbortController(); let timer = 0, asks = 0;
    const ask = () => void fetchAttachmentTranscript(id, control.signal).then(value => {
      if (control.signal.aborted) return;
      setRow(value);
      if (value.status === 'pending' && ++asks < MOST_ASKS) timer = window.setTimeout(ask, AGAIN_MS);
    }).catch(() => { /* it still plays */ });
    ask();
    return () => { control.abort(); window.clearTimeout(timer); };
  }, [id]);
  if (!row) return null;
  if (row.status === 'pending') return <ReadWordsQuote words={{ status: 'reading' }} locale={locale} disabled={false} />;
  if (!row.effectiveText?.trim()) return null;
  const about = heardAbout(row), said = row.effectiveText;
  const fix = async (correction: string): Promise<FixOutcome> => {
    refusedHere(about, null);
    try { const now = await orStalled(correctAttachmentTranscript(id, { revision: row.revision, correction })); wordsWent(scope, about, correction); setRow(now); return 'saved'; }
    catch (error) {
      if (!alive.current) { void leftUnanswered(scope, about, correction, async () => (await fetchAttachmentTranscript(id)).effectiveText !== row.effectiveText); return 'failed'; }
      if (!(error instanceof ApiError && error.status === 409)) { refusedHere(about, correction); return 'failed'; }
      try {
        const now = await fetchAttachmentTranscript(id), landed = now.effectiveText?.trim() === correction;
        /* Put over what it says now, which is what is under the field from here on. */
        if (!landed && alive.current) keepTyped(scope, heardAbout(now), { text: correction });
        setRow(now); if (landed) return 'saved';
      } catch { /* the older words stay */ }
      return 'changed';
    }
  };
  return <ReadWordsQuote startsOpen={alone} words={{ status: 'ready', text: said }} left={() => readTyped(scope, about)} onWords={next => keepTyped(scope, about, next.trim() === said.trim() ? null : { text: next })} locale={locale} onFix={row.canEdit ? fix : undefined} disabled={false} />;
}
