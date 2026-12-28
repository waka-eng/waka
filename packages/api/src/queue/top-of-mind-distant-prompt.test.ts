/** The writer's prompt with and without distant groups (insight goal, phase 4). Pure; no model. */
import { describe, expect, it } from 'vitest';
import { buildTopOfMindSynthesisRequest } from './gemini.js';
import type { TopOfMindSynthesisInput } from '../lib/model-provider.js';

const base: TopOfMindSynthesisInput = { profileId: 'p', preferredLocale: 'en-US', provisional: false,
  signals: [{ id: 'a', statement: 'A', confidence: 50, evidenceCount: 2, lastEvidenceAt: null, inspirationIds: ['s1', 's3'],
    span: { firstSavedAt: new Date('2026-03-01'), latestSavedAt: new Date('2026-09-01'), early: { saveId: 's3' }, recent: { saveId: 's1' } } },
  { id: 'b', statement: 'B', confidence: 50, evidenceCount: 2, lastEvidenceAt: null, inspirationIds: ['s2'] }],
  saves: [{ id: 's1', savedAt: new Date('2026-09-01'), signalIds: ['a'], material: 'saved 2026-09-01 · note\ntheir words: one' },
    { id: 's2', savedAt: new Date('2026-05-02'), signalIds: ['b'], material: 'saved 2026-05-02 · note\ntheir words: two' }],
  lockedEntries: [], currentEntries: [], recentFeedback: [] };
const text = (input: TopOfMindSynthesisInput) => buildTopOfMindSynthesisRequest(input).contents[0]!.parts[0]!.text!;

describe('the distant groups block', () => {
  it('is absent without groups, and the angles read as before', () => {
    const prompt = text({ ...base, angle: 'cross_context' });
    expect(prompt).not.toContain('distant groups');
    expect(prompt).toContain('saves, newest first');
    // 2026-12-28: what is looked for is an unstated assumption, above all across contexts.
    expect(prompt).toContain('look first for what two or three of these saves take for granted');
  });

  it("shows each group's saves side by side, once, with the signals to cite, and points the cross-context draft at them", () => {
    const groups = [{ saveIds: ['s1', 's2'], signalIds: ['a', 'b'], reason: 'same phrase "x" in saves behind different patterns, 4 months apart' }];
    const prompt = text({ ...base, angle: 'cross_context', distantGroups: groups });
    expect(prompt).toContain('group 1: same phrase "x" in saves behind different patterns, 4 months apart\ncite: a, b\nsave s1 (signals: a)');
    expect(prompt.split('save s1 (signals:').length - 1).toBe(1);
    expect(prompt).not.toContain('other saves, newest first');
    expect(prompt).toContain('look first for one of the distant groups');
    const twice = text({ ...base, distantGroups: [...groups, { saveIds: ['s1', 's3'], signalIds: ['a'], reason: 'r2' }] });
    expect(twice.split('save s1 (signals:').length - 1).toBe(1);
    expect(twice).toContain('save s1 (shown in group 1)');
  });

  it('renders the span only in the change draft, and asks it what moved', () => {
    expect(text({ ...base, angle: 'cross_context' })).not.toContain('earliest: save');
    expect(text({ ...base })).not.toContain('earliest: save');
    expect(text({ ...base, angle: 'change', signals: base.signals.map(row => ({ ...row, span: undefined })) })).toContain('look first for where the attention has moved');
    // A revision of the change draft keeps its span lines; any other revision does not.
    const revisedChange = text({ ...base, revision: { draft: [], reasons: ['x'], angle: 'change' } });
    expect(revisedChange).toContain('earliest: save s3');
    // Whenever span lines render, the sentence that explains them does too.
    expect(revisedChange).toContain('A signal shown with an earliest and a latest save has saves months apart');
    expect(text({ ...base, revision: { draft: [], reasons: ['x'] } })).not.toContain('earliest: save');
    const prompt = text({ ...base, angle: 'change' });
    expect(prompt).toContain('saved from 2026-03-01 to 2026-09-01\nearliest: save s3\nlatest: save s1');
    expect(prompt).toContain('look first for what moved');
  });
});
