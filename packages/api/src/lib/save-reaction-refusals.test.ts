/** WHY A SAVE'S LINE WAS REFUSED, AS A CODE (2026-12-11).
 *
 * About one save in five got no line in the live eval, and nothing said
 * which check refused it. Each refusal now names its check, never the words.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The gate is pure. */
import { describe, expect, it } from 'vitest';
import { gateSaveReaction, judgeSaveReaction } from './save-reaction-gates.js';

const ground = 'A studio with one chair in it, rented by the hour.';
const context = { ground, recent: [], preferredLocale: 'en-US' as const };
const judge = (line: string, anchor = 'chair', connectsTo: string[] = []) => judgeSaveReaction({ line, anchor, connectsTo }, context);

describe('a refused line says which check refused it', () => {
  it('passes a grounded line through unchanged, as gateSaveReaction does', () => {
    expect(judge('One chair, by the hour. Small on purpose?')).toEqual({ line: 'One chair, by the hour. Small on purpose?', connectsTo: [] });
    expect(gateSaveReaction({ line: 'One chair, by the hour. Small on purpose?', anchor: 'chair', connectsTo: [] }, context)).not.toBeNull();
  });

  it('names each check', () => {
    expect(judge('')).toEqual({ refused: 'empty' });
    expect(judge('One chair — small on purpose?')).toEqual({ refused: 'dash' });
    expect(judge('One chair, by the hour.', 'piano')).toEqual({ refused: 'anchor' });
    expect(judge('One chair, by the hour.', 'chair', ['not-offered'])).toEqual({ refused: 'uncited_save' });
    expect(judge(`One chair. ${'Small on purpose, and quiet, and yours. '.repeat(8)}`)).toEqual({ refused: 'too_long' });
    expect(judge('의자 하나, 시간 단위로.')).toEqual({ refused: 'wrong_language' });
    /* Since 2026-12-28 any content word of the save is enough, not only the anchor's. */
    expect(judge('Small things can wait.', 'studio')).toEqual({ refused: 'anchor_unused' });
  });

  /* A held-out reading, 2026-12-28: the opening sentence named "2호점", its
     digit was refused, and "자리가 많으면 ... 으니까요." was said alone. */
  it('never says what is left when the sentence it leaned on was cut', () => {
    expect(judge('Would the 2nd chair pay for itself? One chair may be the point.')).toEqual({ refused: 'nothing_left' });
    expect(judge('One chair may be the point. Would the 2nd pay for itself?')).toEqual({ line: 'One chair may be the point.', connectsTo: [] });
  });

  /* A reviewer's probe, 2026-12-28: "time" is in the save and says nothing about it. */
  it('is not about a save through a word any save might hold, in either language', () => {
    const potter = { ground: 'A potter in Icheon who fires her kiln only at night, when there is time to be alone.', recent: [], preferredLocale: 'en-US' as const };
    expect(judgeSaveReaction({ line: 'Maybe you could give yourself more time this week.', anchor: 'potter', connectsTo: [] }, potter)).toEqual({ refused: 'anchor_unused' });
    expect(judgeSaveReaction({ line: 'Maybe a kiln at night needs nobody else.', anchor: 'potter', connectsTo: [] }, potter)).not.toHaveProperty('refused');
    const korean = { ground: '밤에만 가마에 불을 때는 도예가. 혼자 있는 시간이 필요해서래요.', recent: [], preferredLocale: 'ko-KR' as const };
    expect(judgeSaveReaction({ line: '이번 주에는 나를 위한 시간을 조금 더 내보면 어때요?', anchor: '도예가', connectsTo: [] }, korean)).toEqual({ refused: 'anchor_unused' });
    expect(judgeSaveReaction({ line: '가마에 불을 때는 날이 쉬는 날일지도 몰라요.', anchor: '도예가', connectsTo: [] }, korean)).not.toHaveProperty('refused');
  });

  /* First days written by hand, 2026-12-28: "전과할까" answered with "전과할지". */
  it('hears a Korean word of the save through a changed ending, and not through a word that only starts like it', () => {
    const asked = { ground: '전과할까 진짜', recent: [], preferredLocale: 'ko-KR' as const };
    expect(judgeSaveReaction({ line: '전과할지는 그 과 수업에 하루 앉아 보고 정해도 될지 몰라요.', anchor: '전과할까', connectsTo: [] }, asked)).not.toHaveProperty('refused');
    expect(judgeSaveReaction({ line: '전기 요금부터 보는 게 나을지도 몰라요.', anchor: '전과할까', connectsTo: [] }, asked)).toEqual({ refused: 'anchor_unused' });
    const met = { ...asked, ground: '사람들한테 진짜 고마웠던 도예가' };
    expect(judgeSaveReaction({ line: '사람을 더 만나 보면 어때요?', anchor: '도예가', connectsTo: [] }, met)).toEqual({ refused: 'anchor_unused' });
  });

  it('refuses in gateSaveReaction exactly when it names a reason', () => {
    for (const line of ['', 'One chair — yes.', 'By the hour.', 'One chair, by the hour.']) {
      const judged = judgeSaveReaction({ line, anchor: 'chair', connectsTo: [] }, context);
      expect(gateSaveReaction({ line, anchor: 'chair', connectsTo: [] }, context) === null).toBe('refused' in judged);
    }
  });
});
