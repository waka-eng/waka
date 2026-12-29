/**
 * WHAT IS ON HOME THE MOMENT SOMETHING OF THEIRS IS IN, on their first three
 * (`lib/own-words`). Their words are lit over the bubble, once (`SaidWhole`);
 * the bubble never says them again. It says that WAKA heard, or what it has gone
 * to do with them, over the same three lights as every wait.
 */
import { useLayoutEffect, useRef } from 'react';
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

/** THE LIGHTS' ROOM is there before them, so nothing jumps as they come; when they are
    over it closes, once and slowly, and only the bubble's top moves. */
export function LightsRow({ doing, over, rowLess = false }: { doing: boolean; over: boolean; /** A row of words went with the lights. */ rowLess?: boolean }): JSX.Element {
  return <span className={`waka-said-room${doing ? ' jar-char-bubble-thinking waka-kept-lights' : ''}`} data-over={over ? rowLess ? 'row' : '' : undefined} aria-hidden="true">
    {doing ? <span className="chat-thinking-dots"><i /><i /><i /></span> : null}
  </span>;
}

export function SaidBack({ words, first, attachments, doing, over, came, locale }: {
  /** Their own words are lit above. */ words: boolean; /** It is the first thing of theirs there is. */ first: boolean; attachments: Kinds; doing: Doing;
  /** Nothing more is coming. */ over: boolean; came: boolean; locale: SupportedLocale;
}): JSX.Element {
  const say = (key: MessageKey) => t(locale, key);
  const wait = doing === 'comparing' ? say('worldBubbleComparing') : doing === 'reading' ? say(readingOf(attachments)) : doing === 'thinking' ? say('savedThinking') : null;
  /* Two rows go to one as it ends: the room closes from that much more, so nothing jumps. */
  const rows = useRef(1), before = rows.current;
  const line = came ? say('worldSavedAfterWait')
    : words ? first && doing !== 'reading' ? `${say('saidBackHeard')}\n${say('saidBackHere')}` : wait ?? say('saidBackHere')
    /* a photo and a recording say first that they are in, as they always did */
    : !wait ? say(inHere(attachments)) : wait === say('saidBackReading') ? wait : `${say('worldBubbleKept')}.\n${wait}`;
  const now = line.split('\n').length, closing = useRef(false);
  if (over && !doing && !closing.current) closing.current = before > now;
  rows.current = now;
  return <>
    <span className="jar-char-bubble-reading waka-said-back">{line}</span>
    <LightsRow doing={doing !== null} over={over && doing === null} rowLess={closing.current} />
  </>;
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
