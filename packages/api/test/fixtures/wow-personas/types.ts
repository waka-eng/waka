/**
 * THE PEOPLE A READING IS MEASURED AGAINST (goal: docs/goals/wow-insights.md).
 *
 * Each persona is a fictional person with months of saves, written the way
 * WAKA stores them: typed words, screenshots as the words the image reader
 * transcribed plus a short scene (the "Words: ..." / "Image: ..." shape
 * `image-description.ts` writes), links with their title and an excerpt of
 * the page, voice saves as their transcript, and onboarding answers beside
 * the question they answered.
 *
 * `truths` are what a perceptive friend would notice after reading every save
 * in order: shapes that cross contexts, tensions the person holds, a change
 * over time. They are hidden from the pipeline and only the judge sees them.
 * `markers` are a few words a reading that found the truth would likely use;
 * the deterministic judge matches on them, the model judge reads the claim.
 *
 * Saves may contain realistic punctuation, dashes included: they are the
 * person's words, not WAKA's. Only what WAKA says back is held to the copy
 * rules. Every name, place pairing and detail here is invented.
 */
import type { SupportedLocale } from '../../../src/lib/locales.js';

interface SaveBase {
  /** ISO timestamp of the save. */
  at: string;
}

export type PersonaSave =
  | (SaveBase & { kind: 'note'; text: string })
  /** A screenshot: `words` is what the image reader transcribed, `scene` what it saw. */
  | (SaveBase & { kind: 'screenshot'; text?: string; words: string; scene: string; name?: string })
  | (SaveBase & { kind: 'link'; text?: string; url: string; title: string; excerpt: string })
  | (SaveBase & { kind: 'voice'; text?: string; transcript: string })
  | (SaveBase & { kind: 'onboarding'; question: string; text: string });

export type PersonaSaveKind = PersonaSave['kind'];

export interface PersonaTruth {
  id: string;
  /** What a perceptive friend would say, in plain words. */
  claim: string;
  /** Words a reading that found this would likely use (any one counts). Whole
   * words: a Latin marker matches its inflections, a Korean one may take a particle. */
  markers: string[];
}

export interface Persona {
  id: string;
  /** Fictional first name, used only in reports. */
  name: string;
  locale: SupportedLocale;
  /** One line for the report, never shown to the pipeline. */
  sketch: string;
  saves: PersonaSave[];
  /** Hidden from the pipeline. Three to five. */
  truths: PersonaTruth[];
  /** Phrases the person keeps using, verbatim. */
  phrases: string[];
}

/** The words a save carries, flattened the way a reader would see them. */
export function saveWords(save: PersonaSave): string {
  switch (save.kind) {
    case 'note': return save.text;
    case 'onboarding': return `${save.question}\n${save.text}`;
    case 'screenshot': return [save.text, `Words: ${save.words}`, `Image: ${save.scene}`].filter(Boolean).join('\n');
    case 'link': return [save.text, save.title, save.excerpt].filter(Boolean).join('\n');
    case 'voice': return [save.text, save.transcript].filter(Boolean).join('\n');
  }
}
