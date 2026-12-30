import { textLang } from "../lib/text-lang";
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { fetchTopOfMind, updateTopOfMindEntry, type ApiTopOfMindEntry } from '../lib/api/top-of-mind';
import { useOptionalAuth } from '../lib/auth-context';
import { t, type SupportedLocale } from '../lib/locales';
import { keepTyped, readTyped } from '../lib/typed-answers';

export interface ReadingDetailActions {
  profileId: string;
  onUpdated: () => void;
  onMutation?: () => () => void;
}
/**
 * PUTTING A LINE RIGHT, WHERE IT STANDS (2026-12-30). The field is the sentence: in WAKA's bubble, the size and
 * place the sentence had, with what it came from still beside it. REPLACES a page of its own, which was the words
 * at the top of an empty night with two small ones floating far under them. `foot` is where the press goes, under
 * WAKA: Save is the one clear one. Loaded only when Edit is pressed; the words stay bound to the wording and
 * profile shown, even if Home refreshes behind the page.
 */
export default function ReadingDetails({ text, locale, actions, foot, onClose, onSaved }: {
  text: string; locale: SupportedLocale; actions: ReadingDetailActions;
  /** Where the presses stand; under the field without one. */ foot?: HTMLElement | null;
  onClose: () => void; /** The words that now stand, before the reading is read again. */ onSaved?: (words: string) => void;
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
  const [busy, setBusy] = useState(false), [asks, setAsks] = useState(false);
  const leave = () => { if (busy) return; if (words !== text) setAsks(true); else onClose(); };
  const field = useRef<HTMLTextAreaElement>(null);
  /* Written at the end of the sentence, not before it. */
  useEffect(() => { const at = field.current; if (at) { at.focus({ preventScroll: true }); at.setSelectionRange(at.value.length, at.value.length); } }, []);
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
      onSaved?.(words.trim());
      actions.onUpdated();
      onClose();
    } catch { if (alive.current) setNotSaved(true); }
    finally { finish?.(); if (alive.current) setBusy(false); }
  };
  const lost = !loading && !entry;
  const acts = <>
    {asks ? <p className="waka-line-tells" role="alert">{t(locale, 'worldReadingDiscardConfirm')}</p>
      : lost ? <p className="waka-line-tells" role={failed ? 'alert' : 'status'}>{t(locale, failed ? 'worldReadingDetailsFailedBeside' : 'worldReadingDetailsChanged')}</p>
      : notSaved ? <p className="waka-line-tells" role="alert">{t(locale, 'worldNotSaved')}</p> : null}
    {asks ? <button type="button" className="waka-line-ask" autoFocus onClick={() => { setAsks(false); field.current?.focus(); }}>{t(locale, 'worldReadingKeepEditing')}</button>
      : lost ? failed ? <button type="button" className="waka-line-ask" onClick={() => setRetry(n => n + 1)}>{t(locale, 'worldRetry')}</button> : null
      : <button type="button" className="waka-line-ask" disabled={busy || !entry || !words.trim()} onClick={() => void write()}>{t(locale, 'worldSave')}</button>}
    <button type="button" className="waka-line-aside" disabled={busy} onClick={asks ? onClose : leave}>{t(locale, asks ? 'worldReadingDiscard' : 'worldCancel')}</button>
  </>;
  /* The sentence as it is typed is what the bubble is as tall as; the field lies on it. */
  return <>
    {lost ? <p className="waka-line-said jar-char-bubble-reading" lang={textLang(text)}>{text}</p>
      : <span className="waka-line-write jar-char-bubble-reading" onKeyDown={event => { if (event.key === 'Escape' && !event.nativeEvent.isComposing) { event.preventDefault(); event.stopPropagation(); leave(); } }}>
        <span aria-hidden="true">{words}{'\u200b'}</span>
        <textarea ref={field} aria-label={t(locale, 'worldEditWording')} value={words} lang={textLang(words)} rows={1} maxLength={2000} disabled={busy} onChange={event => type(event.currentTarget.value)} />
      </span>}
    {foot === undefined ? acts : foot ? createPortal(acts, foot) : null}
  </>;
}
