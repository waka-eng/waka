import { textLang } from "../lib/text-lang";
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { fetchTopOfMind, updateTopOfMindEntry, type ApiTopOfMindEntry } from '../lib/api/top-of-mind';
import { useOptionalAuth } from '../lib/auth-context';
import { orStalled } from '../lib/or-stalled';
import { t, type SupportedLocale } from '../lib/locales';
import { helpIn, orHeard, type Help } from '../lib/help-heard';
import { HelpHere } from './HelpHere';
import { keepTyped, lineKey, readTyped, useRefusedHere, wordsDidNotGo, wordsSeen, wordsWent } from '../lib/typed-answers';

/** What a line says now: their own words where they put it right. */
const says = (line: ApiTopOfMindEntry) => line.closer?.trim() || line.body;

export interface ReadingDetailActions {
  profileId: string;
  onUpdated: () => void;
  onMutation?: () => () => void;
  /** Their words as they are pressed: home hears what they say (`help-heard`). */
  onWords?: (words: string) => void;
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
  const accountId = useOptionalAuth()?.account?.id, scope = accountId ? { accountId, profileId: actions.profileId } : null;
  /* What they typed is here until the server has it or they put it away; leaving the page is neither (2026-12-31). */
  const about = `reword:${lineKey(text)}`;
  const [words, setWords] = useState(() => readTyped(scope, about)?.text ?? text), written = useRef(words); written.current = words;
  const type = (next: string) => { setWords(next); setNotSaved(false); keepTyped(scope, about, next !== text ? { text: next } : null); };
  /* Beside their words from the press on, whether they go or not; they stood here as the page opened. */
  const [help, setHelp] = useState<Help | null>(() => words !== text ? helpIn(words) : null), [stood] = useState(help !== null);
  /* Said on the bar no more: they are in front of them. */
  useEffect(() => wordsSeen(scope, about), []); // eslint-disable-line react-hooks/exhaustive-deps
  const letGo = () => { keepTyped(scope, about, null); onClose(); };
  const [busy, setBusy] = useState(false), [asks, setAsks] = useState(false);
  const leave = () => { if (busy) return; if (!entry && !loading) onClose(); else if (words !== text) setAsks(true); else letGo(); };
  const field = useRef<HTMLTextAreaElement>(null);
  /* Written at the end of the sentence, not before it. */
  useEffect(() => { const at = field.current; if (at) { at.focus({ preventScroll: true }); at.setSelectionRange(at.value.length, at.value.length); } }, []);
  const alive = useRef(true), refusedHere = useRefusedHere(scope);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => {
    const abort = new AbortController(); setLoading(true); setFailed(false);
    fetchTopOfMind({ profile: actions.profileId }, abort.signal).then(next => {
      if (abort.signal.aborted) return;
      setEntry(next?.entries.find(item => !item.dismissed && says(item) === text) ?? null);
    }).catch(() => { if (!abort.signal.aborted) setFailed(true); })
      .finally(() => { if (!abort.signal.aborted) setLoading(false); });
    return () => abort.abort();
  }, [actions.profileId, text, retry]);
  /* ONE ACT HERE: EDIT. A second answer row ("Give feedback": True,
     Partly true, Not true) sat under a sentence whose answers the creature
     already asks for (Law 11: a page gets one ask). */
  const write = async () => {
    if (!entry || busy || !words.trim()) return;
    const sent = words.trim(), finish = actions.onMutation?.();
    const stands = () => { wordsWent(scope, about, sent); if (alive.current) { setBusy(false); onSaved?.(sent); } actions.onUpdated(); if (alive.current) onClose(); };
    const heard = helpIn(sent); if (heard) setHelp(was => orHeard(was, heard)); actions.onWords?.(sent);
    setBusy(true); setNotSaved(false); refusedHere(about, null);
    try {
      await orStalled(updateTopOfMindEntry(entry.id, { body: sent }, { profile: actions.profileId }));
      finish?.(); stands();
    } catch {
      finish?.();
      if (alive.current) { setNotSaved(true); setBusy(false); }
      /* The answer can be lost and not the words, and another device can have put it right since: the line is read
         again before anything is said of it. */
      const now = await orStalled(fetchTopOfMind({ profile: actions.profileId })).catch(() => null);
      const there = now?.entries.filter(item => !item.dismissed).map(says);
      if (there?.includes(sent) && (!alive.current || written.current.trim() === sent)) stands();
      else if (!alive.current) { if (there && !there.includes(text)) { wordsWent(scope, about, sent); actions.onUpdated(); } else wordsDidNotGo(scope, about, sent); }
      else if (!there || there.includes(text)) refusedHere(about, sent);
    }
  };
  const lost = !loading && !entry;
  const acts = <>
    {asks ? <p className="waka-line-tells" role="alert">{t(locale, 'worldReadingDiscardConfirm')}</p>
      : lost ? <p className="waka-line-tells" role={failed ? 'alert' : 'status'}>{t(locale, failed ? 'worldReadingDetailsFailedBeside' : 'worldReadingDetailsChanged')}</p>
      : notSaved ? <p className="waka-line-tells" role="alert">{t(locale, 'worldNotSaved')}</p> : null}
    {asks ? <button type="button" className="waka-line-ask" autoFocus onClick={() => { setAsks(false); field.current?.focus(); }}>{t(locale, 'worldReadingKeepEditing')}</button>
      : lost ? failed ? <button type="button" className="waka-line-ask" onClick={() => setRetry(n => n + 1)}>{t(locale, 'worldRetry')}</button> : null
      : <button type="button" className="waka-line-ask" disabled={busy || !entry || !words.trim()} onClick={() => void write()}>{t(locale, 'worldSave')}</button>}
    <button type="button" className="waka-line-aside" disabled={busy} onClick={asks ? letGo : leave}>{t(locale, asks ? 'worldReadingDiscard' : 'worldCancel')}</button>
    {help ? <HelpHere help={help} stood={stood} locale={locale} /> : null}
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
