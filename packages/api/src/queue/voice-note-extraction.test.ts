/**
 * A VOICE NOTE IS THE PERSON SPEAKING.
 *
 * Live (principles-as-context goal, 2026-12-09), every voice note a persona
 * recorded yielded no pattern: the extraction prompt called its transcript
 * "a recording they saved", someone else's views. In the app, audio comes
 * only from the person's own microphone, so for their saves it is their
 * words. An agent's audio keeps the caution.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The prompt is built by the
 * real builder and read as text; no model is called.
 */
import { describe, expect, it } from 'vitest';

import { buildSignalExtractionRequest } from './gemini.js';
import type { SignalCandidateExtractionInput } from '../lib/model-provider.js';

const voice = (source: 'app' | 'agent'): SignalCandidateExtractionInput => ({
  profileId: 'p1', preferredLocale: 'en-US',
  inspiration: { id: 'i1', text: '', source, createdAt: new Date('2026-07-30T00:00:00.000Z') },
  reflections: [],
  attachments: [{ kind: 'audio_transcription', label: 'voice.webm', text: 'I keep fixing things for people instead of just being there with them.' }],
  existingCategories: [], existingStatements: [], relatedInspirations: [],
});
const promptOf = (input: SignalCandidateExtractionInput) => buildSignalExtractionRequest(input).contents[0]!.parts[0]!.text!;

describe('a voice note in signal extraction', () => {
  it('is read as the person\'s own words when they recorded it', () => {
    const prompt = promptOf(voice('app'));
    expect(prompt).toContain("the person's own words, spoken");
    expect(prompt).not.toContain("The speaker's views are not necessarily the owner's");
    expect(prompt).toContain('I keep fixing things for people');
  });
  it('keeps the caution for an agent\'s recording', () => {
    expect(promptOf(voice('agent'))).toContain("The speaker's views are not necessarily the owner's");
  });
});
