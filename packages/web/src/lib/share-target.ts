/** What a share sheet is opened on. Apart from the sheet, so home can name one without holding the sheet itself. */
import { formatMessage, type SupportedLocale } from './locales';
import { dateStamp } from './words';

export interface ShareTarget {
  kind: "inspiration" | "topOfMind";
  /** The words as they are kept. The card starts with exactly these. */
  text: string;
  /** The one muted line above the words: when it was kept, or the day it was on your mind
      (the date alone: the bubble under it already says what it is, 2026-12-28). */
  proof?: string;
  /** An image attached to the save, drawn above the words when it can be read. */
  photoId?: string | null;
}

/** A save as a card: its words, the day it was kept, and its first photo.
    One builder, so the archive's note and the open card make the same card. */
export function inspirationShareTarget(
  locale: SupportedLocale,
  save: { text: string; capturedMs: number; attachments?: readonly { id: string; type: string }[] | null },
): ShareTarget {
  return {
    kind: "inspiration",
    text: save.text,
    proof: formatMessage(locale, "worldShareKept", { date: dateStamp(save.capturedMs, locale) }),
    photoId: save.attachments?.find((item) => item.type === "image")?.id ?? null,
  };
}
