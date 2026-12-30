/**
 * WHAT IS ON HOME THE MOMENT SOMETHING OF THEIRS IS IN, on their first three
 * (`lib/own-words`). Their words are lit over the bubble, once (`SaidWhole`);
 * the bubble never says them again. It says that WAKA heard, or what it has gone
 * to do with them; while it does, WAKA chews (`SimApi.read`).
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ApiAttachmentSummary } from '../lib/api';
import { t, type MessageKey, type SupportedLocale } from '../lib/locales';
import { textLang } from '../lib/text-lang';

type Kinds = readonly Pick<ApiAttachmentSummary, 'type'>[];
type Doing = 'comparing' | 'reading' | 'thinking' | null;

/** What has to be read first, by what it is. */
export const readingOf = (attachments: Kinds): MessageKey => {
  const has = (type: string) => attachments.some(item => item.type === type);
  return has('image') ? 'worldBubbleReadingFirst' : has('link') ? 'saidBackReading' : has('audio') ? 'saidBackListening' : 'worldBubbleReadingFirst';
};
/** With no words of theirs, it is named by what it is. */
const inHere = (attachments: Kinds): MessageKey => {
  const [first] = attachments;
  return first?.type === 'image' ? 'saidBackPhoto' : first?.type === 'audio' ? 'saidBackRecording' : first?.type === 'link' ? 'saidBackLink' : 'saidBackHere';
};

/** The first one's own sentence is read before anything follows it. */
export const HEARD_READ_MS = 6_000;

export function SaidBack({ words, first, attachments, doing, came, quiet = false, locale }: {
  /** Their own words are lit above. */ words: boolean; /** It is the first thing of theirs there is. */ first: boolean; attachments: Kinds; doing: Doing; came: boolean;
  /** The quiet days (`lib/still-days`): nothing is announced. */ quiet?: boolean; locale: SupportedLocale;
}): JSX.Element {
  const say = (key: MessageKey) => t(locale, key);
  const wait = doing === 'comparing' ? say('worldBubbleComparing') : doing === 'reading' ? say(readingOf(attachments)) : doing === 'thinking' ? say('savedThinking') : null;
  /* THE FIRST ONE IS TOLD THAT SOMETHING IS COMING (2026-12-30, a hall of 150). Its thought can take
     half a minute, and "I heard you" alone reads as the end of it: they put the phone away. Once that
     has been read, and only while the thought is being written, the second line says so. */
  const mayTell = words && first && !came && !quiet && (doing === 'thinking' || doing === 'comparing');
  const [told, setTold] = useState(false);
  useEffect(() => {
    if (!mayTell) { setTold(false); return undefined; }
    const later = window.setTimeout(() => setTold(true), HEARD_READ_MS);
    return () => window.clearTimeout(later);
  }, [mayTell]);
  const heard = words && first && !came && doing !== 'reading';
  const line = came ? say('worldSavedAfterWait')
    : words ? wait ?? say('saidBackHere')
    /* a photo and a recording say first that they are in, as they always did */
    : !wait ? say(inHere(attachments)) : wait === say('saidBackReading') ? wait : `${say('worldBubbleKept')}.\n${wait}`;
  if (!heard) return <span className="jar-char-bubble-reading waka-said-back">{line}</span>;
  /* `data-next` keeps the room of the longer sentence, so the bubble is one size before and after. */
  const next = say('savedThinking'), saysNext = told && mayTell;
  return <span className="jar-char-bubble-reading waka-said-back" data-next={quiet ? undefined : next}>
    {say('saidBackHeard')}{'\n'}<span key={saysNext ? 'next' : 'here'} className={saysNext ? 'waka-said-next' : undefined}>{saysNext ? next : say('saidBackHere')}</span>
  </span>;
}

const ROWS = 3;
/** Their words, lit on the night over the bubble: whole words of them, in as many whole
    rows as there is room for under the corner's button. */
export function SaidWhole({ words }: { words: string }): JSX.Element {
  const at = useRef<HTMLParagraphElement>(null);
  useLayoutEffect(() => {
    const line = at.current, place = line?.parentElement, body = place?.querySelector<HTMLElement>('.jar-char-bubble-body');
    if (!line || !place || !body) return undefined;
    let most = ROWS, tall = place.clientHeight;
    const fit = () => {
      /* a turned phone is measured anew; the bubble growing takes rows, and settling gives none back */
      if (place.clientHeight !== tall) { tall = place.clientHeight; most = ROWS; }
      const box = getComputedStyle(place), own = getComputedStyle(line), row = parseFloat(own.lineHeight);
      line.textContent = words; line.style.maxHeight = ''; line.style.visibility = '';
      if (!(row > 0 && tall > 0)) return;
      const space = tall - parseFloat(box.paddingTop) - parseFloat(box.paddingBottom) - body.offsetHeight - parseFloat(own.marginBottom);
      most = Math.max(0, Math.min(most, Math.floor(space / row + 0.05)));
      const high = Math.ceil(row * most) + 1;
      line.style.maxHeight = `${high}px`; if (!most) { line.style.visibility = 'hidden'; return; }
      const parts = words.split(' ');
      while (line.scrollHeight > high && parts.length > 1) { parts.pop(); line.textContent = `${parts.join(' ').replace(/[\s,.·:;]+$/u, '')}…`; }
    };
    fit();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const watch = new ResizeObserver(fit); watch.observe(place); watch.observe(body);
    return () => watch.disconnect();
  }, [words]);
  return <p ref={at} className="waka-said-whole" lang={textLang(words)} />;
}
