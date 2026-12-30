import { textLang } from "../lib/text-lang";
import { useEffect, useRef, useState } from 'react';
import { fetchTopOfMind, updateTopOfMindEntry, type ApiTopOfMindEntry } from '../lib/api/top-of-mind';
import { useOptionalAuth } from '../lib/auth-context';
import { t, type SupportedLocale } from '../lib/locales';
import { keepTyped, readTyped } from '../lib/typed-answers';

export interface ReadingDetailActions {
  profileId: string;
  onUpdated: () => void;
  onMutation?: () => () => void;
}
/** The read's editor, loaded only when Edit is pressed. The words it edits
 * stay bound to the wording and profile shown, even if Home refreshes behind
 * the page. */
export default function ReadingDetails({ text, locale, actions, onClose, onEditState }: {
  text: string; locale: SupportedLocale; actions: ReadingDetailActions; onClose: () => void; onEditState?: (state: { dirty: boolean; busy: boolean }) => void;
}) {
  const [entry, setEntry] = useState<ApiTopOfMindEntry | null>(null);
  const [loading, setLoading] = useState(true), [failed, setFailed] = useState(false), [notSaved, setNotSaved] = useState(false), [retry, setRetry] = useState(0);
  const [words, setWords] = useState(text);
  const accountId = useOptionalAuth()?.account?.id, scope = accountId ? { accountId, profileId: actions.profileId } : null;
  const about = entry ? `reword:${entry.id}` : null;
  const type = (next: string) => { setWords(next); setNotSaved(false); if (about) keepTyped(scope, about, next !== text ? { text: next } : null); };
  /* A phone closing the app takes nothing off the page first, so what is put
     away here (saved, cancelled, let go) goes and what was cut off stays. */
  useEffect(() => { if (!about || !scope) return; const left = readTyped(scope, about); if (left) setWords(left.text);
    return () => keepTyped(scope, about, null); }, [about, scope?.accountId, scope?.profileId]); // eslint-disable-line react-hooks/exhaustive-deps
  const [busy, setBusy] = useState(false);
  useEffect(() => { onEditState?.({ dirty: words !== text, busy }); }, [words, text, busy, onEditState]);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    const abort = new AbortController(); setLoading(true); setFailed(false);
    fetchTopOfMind({ profile: actions.profileId }, abort.signal).then(next => {
      if (abort.signal.aborted) return;
      setEntry(next?.entries.find(item => !item.dismissed && (item.closer?.trim() || item.body) === text) ?? null);
    }).catch(() => { if (!abort.signal.aborted) setFailed(true); })
      .finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, [actions.profileId, text, retry]);
  /* ONE ACT HERE: EDIT. A second answer row ("Give feedback": True,
     Partly true, Not true) sat under a sentence whose answers the creature
     already asks for (Law 11: a page gets one ask). */
  const write = async () => {
    if (!entry || busy || !words.trim()) return;
    setBusy(true); setNotSaved(false); const finish = actions.onMutation?.();
    try {
      await updateTopOfMindEntry(entry.id, { body: words.trim() }, { profile: actions.profileId });
      finish?.();
      if (!alive.current) return;
      actions.onUpdated();
      onClose();
    } catch { if (alive.current) setNotSaved(true); }
    finally { finish?.(); if (alive.current) setBusy(false); }
  };
  if (loading) return <p role="status">{t(locale, 'worldSourceChecking')}</p>;
  if (!entry) return <p role={failed ? 'alert' : 'status'}>{t(locale, failed ? 'worldReadingDetailsFailedBeside' : 'worldReadingDetailsChanged')}
    {failed ? <button onClick={() => setRetry(n => n + 1)}>{t(locale, 'worldRetry')}</button> : null}</p>;
  return <div className="waka-reading-details">
    {/* THE READ, WRITABLE, AND NOTHING AROUND IT (founder, 2026-11-12, of
        this page: "sooo big and ugly"): no "Last updated", no locked hint,
        no sources; where a read came from is Why?'s chat. */}
    <div>
      <textarea aria-label={t(locale, 'worldEditWording')} autoFocus value={words} lang={textLang(words)} maxLength={2000} disabled={busy} onChange={event => type(event.currentTarget.value)} />
      <button disabled={busy} onClick={onClose}>{t(locale, 'worldCancel')}</button>
      <button disabled={busy || !words.trim()} onClick={() => void write()}>{t(locale, 'worldSave')}</button>
    </div>
    {notSaved ? <p role="alert">{t(locale, 'worldNotSaved')}</p> : null}
  </div>;
}
