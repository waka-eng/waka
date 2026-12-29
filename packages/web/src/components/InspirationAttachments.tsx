import { useEffect, useRef, useState } from 'react';
import { fetchAttachmentUrl, type ApiAttachmentSummary } from '../lib/api';
import { formatMessage, t, type SupportedLocale } from '../lib/locales';
import { AttachmentTranscript } from './AttachmentTranscript';
import { AttachmentPreview } from './AttachmentPreview';
import { HeardWords } from './HeardWords';
import { NotePicture } from './NotePicture';
import { HomeActionIcon } from './HomeActionIcon';
import { shownAttachmentLabel } from '../lib/attachment-label';

/* ═══ A SAVED RECORDING PLAYS IN THE PAGE'S OWN MATERIAL (audit NOTE-05,
   2026-12-27) ═══ The browser's own player was a white pill, the brightest
   thing on a dark page, and brightness here means something (light is the
   only meaning channel). This is the press the note being written already
   uses on its recording tile (play / pause, the same two names), and a line
   of small lights that fills as it plays. A press on the line moves to that
   place. No clock: states render, numerals never. */
const VOICE_LIGHTS = 32;
function VoicePlayer({ url, name, locale, onError }: { url: string; name: string; locale: SupportedLocale; onError: () => void }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false), [part, setPart] = useState(0);
  const lit = Math.round(part * VOICE_LIGHTS);
  const press = formatMessage(locale, playing ? 'worldComposerPauseFile' : 'worldComposerPlayFile', { name });
  return <div className="waka-voice" data-playing={playing ? '' : undefined}>
    <audio ref={audio} src={url} preload="metadata" aria-hidden="true" onError={onError}
      onTimeUpdate={event => { const node = event.currentTarget; setPart(Number.isFinite(node.duration) && node.duration > 0 ? node.currentTime / node.duration : 0); }}
      onPause={() => setPlaying(false)} onPlay={() => setPlaying(true)}
      onEnded={() => { setPlaying(false); setPart(0); }} />
    <button type="button" className="waka-voice-press" aria-label={press} title={press}
      onClick={() => { const node = audio.current; if (!node) return; if (node.paused) void node.play()?.catch(() => undefined); else node.pause(); }}>
      <HomeActionIcon kind={playing ? 'pause' : 'play'} />
    </button>
    <span className="waka-voice-line" aria-hidden="true"
      onClick={event => {
        const node = audio.current; if (!node || !Number.isFinite(node.duration) || node.duration <= 0) return;
        const box = event.currentTarget.getBoundingClientRect(); if (!box.width) return;
        node.currentTime = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)) * node.duration;
      }}>
      {Array.from({ length: VOICE_LIGHTS }, (_, index) => <i key={index} data-lit={index < lit ? '' : undefined} />)}
    </span>
  </div>;
}

function Attachment({ item, locale,readOnly,quiet,alone }: { item: ApiAttachmentSummary; locale: SupportedLocale;readOnly:boolean;quiet:boolean;alone:boolean }) {
  const [url, setUrl] = useState(''), [failed, setFailed] = useState(false), [retry, setRetry] = useState(0);
  useEffect(() => {
    if (item.type === 'link' || item.type === 'image') return;
    const controller = new AbortController(); setUrl(''); setFailed(false);
    void fetchAttachmentUrl(item.id, controller.signal).then(value => { if (!controller.signal.aborted) setUrl(value); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [item.id, item.type, retry]);
  /* THE LOCALE WENT NO FURTHER THAN THIS FILE'S OWN THREE STRINGS.
     It was held here, used for `worldAttachmentOpenFailed` and the two lines
     beside it, and handed to NEITHER child — so the shelf said "Opening
     attachment…" in Korean and then every sentence inside the preview and the
     transcript in English. Reading this file was not enough to see that,
     because the locale is plainly in use on the lines that have it; what was
     missing is invisible until you open the children. Both now require it. */
  if (item.type === 'link') return <div className="jar-saved-attachment"><AttachmentPreview item={item} locale={locale} readOnly={readOnly} /></div>;
  /* ═══ A PICTURE IS SHOWN AS THE PAGE SHOWS IT (founder, 2026-11-27) ═════
     Full width, trimmed of the other phone, a tap to see it whole. "Open
     original image ↗" went: the whole view is the original, untrimmed, and
     a saved inspiration's ⋯ downloads it. */
  if (item.type === 'image') return <div className="jar-saved-attachment">
    <NotePicture id={item.id} label={shownAttachmentLabel(locale, item)} locale={locale} />
    {!quiet ? <AttachmentPreview item={item} locale={locale} readOnly={readOnly} /> : null}
  </div>;
  return <div className="jar-saved-attachment">
    {url && item.type === 'audio' ? <VoicePlayer url={url} name={shownAttachmentLabel(locale, item)} locale={locale} onError={() => setFailed(true)} /> : null}
    {item.type === 'audio' && !quiet ? <AttachmentTranscript key={item.id} id={item.id} locale={locale} readOnly={readOnly} /> : null}
    {item.type === 'audio' && quiet ? <HeardWords key={item.id} id={item.id} locale={locale} alone={alone} /> : null}
    {url && item.type === 'file' ? <a href={url} target="_blank" rel="noreferrer">{shownAttachmentLabel(locale, item)}</a> : null}
    {failed ? <p role="alert">{t(locale, 'worldAttachmentOpenFailed')} <button type="button" onClick={() => setRetry(value => value + 1)}>{t(locale, 'worldRoomHistoryRetry')}</button></p> : null}
    {!url && !failed ? <p role="status">{t(locale, 'worldOpeningAttachment')}</p> : null}
  </div>;
}
export function InspirationAttachments({ items, locale,readOnly=false,quiet=false,alone=false }: { items: ApiAttachmentSummary[]; locale: SupportedLocale;readOnly?:boolean;quiet?:boolean;/** Nothing else was saved with them. */alone?:boolean }) {
  return <div className="jar-saved-attachments">{items.map(item => <Attachment key={item.id} item={item} locale={locale} readOnly={readOnly} quiet={quiet} alone={alone && items.length === 1} />)}</div>;
}
