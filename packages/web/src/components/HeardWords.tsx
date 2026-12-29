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
import { useEffect, useState } from 'react';

import { ApiError } from '../lib/api/http';
import { correctAttachmentTranscript, fetchAttachmentTranscript, type ApiAttachmentTranscript } from '../lib/api';
import type { SupportedLocale } from '../lib/locales';
import type { FixOutcome } from '../lib/use-image-words';
import { ReadWordsQuote } from './ImageWords';

const AGAIN_MS = 3000, MOST_ASKS = 20;

export function HeardWords({ id, locale, alone }: { id: string; locale: SupportedLocale;
  /** The recording is all of it: its words are the page's words. */
  alone: boolean }): JSX.Element | null {
  const [row, setRow] = useState<ApiAttachmentTranscript | null>(null);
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
  if (row.status === 'pending') return <ReadWordsQuote kind="heard" words={{ status: 'reading' }} locale={locale} disabled={false} />;
  if (!row.effectiveText?.trim()) return null;
  const fix = async (correction: string): Promise<FixOutcome> => {
    try { setRow(await correctAttachmentTranscript(id, { revision: row.revision, correction })); return 'saved'; }
    catch (error) {
      if (!(error instanceof ApiError && error.status === 409)) return 'failed';
      try { setRow(await fetchAttachmentTranscript(id)); } catch { /* the older words stay */ }
      return 'changed';
    }
  };
  return <ReadWordsQuote kind="heard" startsOpen={alone} words={{ status: 'ready', text: row.effectiveText }} locale={locale} onFix={row.canEdit ? fix : undefined} disabled={false} />;
}
