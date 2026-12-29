/**
 * WHAT WAKA SAYS THE MOMENT SOMETHING OF THEIRS IS IN, on their first three
 * (`lib/last-words.ts` has the rule and why). The end of their own words, the
 * sentence it is from lit above, and one small line that is true right now:
 * that it is in here, or what WAKA has gone to do with it. The three lights
 * under it are the wait's, as they are everywhere (`.waka-kept-lights`).
 */
import type { ApiAttachmentSummary } from '../lib/api';
import type { LastWords } from '../lib/last-words';
import { t, type MessageKey, type SupportedLocale } from '../lib/locales';
import { textLang } from '../lib/text-lang';

export type SaidBackOf = Exclude<LastWords, { kind: 'quiet' }>;
type Doing = 'comparing' | 'reading' | 'thinking' | null;

/** What has to be read first, by what it is. */
export const readingOf = (attachments: readonly Pick<ApiAttachmentSummary, 'type'>[]): MessageKey => {
  const has = (type: string) => attachments.some(item => item.type === type);
  return has('image') ? 'worldBubbleReadingFirst' : has('link') ? 'saidBackReading' : has('audio') ? 'saidBackListening' : 'worldBubbleReadingFirst';
};
/** With no words of theirs, it is named by what it is. */
const inHere = (attachments: readonly Pick<ApiAttachmentSummary, 'type'>[]): MessageKey => {
  const [first] = attachments;
  return first?.type === 'image' ? 'saidBackPhoto' : first?.type === 'audio' ? 'saidBackRecording' : first?.type === 'link' ? 'saidBackLink' : 'saidBackHere';
};

export function SaidBack({ words, attachments, doing, came, locale }: {
  words: SaidBackOf; attachments: readonly Pick<ApiAttachmentSummary, 'type'>[]; doing: Doing; came: boolean; locale: SupportedLocale;
}): JSX.Element {
  const say = (key: MessageKey) => t(locale, key);
  const small: MessageKey = came ? 'worldSavedAfterWait' : doing === 'comparing' ? 'worldBubbleComparing' : doing === 'reading' ? readingOf(attachments) : 'saidBackHere';
  /* One line when there is nothing to quote: what it is doing, or that it is here.
     A photo and a recording say first that they are in, as they always did. */
  const alone = words.kind === 'none' && !came ? doing === 'reading' || doing === 'comparing' ? small : inHere(attachments) : null;
  return <>
    {words.kind === 'said'
      ? <span className="jar-char-bubble-reading waka-said-back" lang={textLang(words.said)}>“{words.said}”</span>
      : <span className="jar-char-bubble-reading waka-said-back">{alone && doing && alone !== 'saidBackReading' ? `${say('worldBubbleKept')}.\n${say(alone)}` : say(alone ?? (words.kind === 'none' ? inHere(attachments) : 'saidBackHeard'))}</span>}
    {alone ? null : <span className="jar-char-bubble-of">{say(small)}</span>}
    {doing ? <span className="jar-char-bubble-thinking waka-kept-lights" aria-hidden="true"><span className="chat-thinking-dots"><i /><i /><i /></span></span> : <span className="waka-said-room" aria-hidden="true" />}
  </>;
}
