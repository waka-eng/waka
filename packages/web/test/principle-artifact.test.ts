/** WHAT THIS MOCKS, AND WHY (gate G6): nothing. Wrapping is exercised with
 * an explicit deterministic width function; real canvas output is checked
 * in the browser. No source or network state is replaced. */
import {expect,it} from 'vitest';
import {balanceArtifactText,fitSharePhoto,fitSizes,wrapArtifactText} from '../src/lib/principle-artifact';
it('preserves Korean, explicit paragraphs and complete emoji graphemes',()=>{
  const segmenter=new Intl.Segmenter(undefined,{granularity:'grapheme'});
  const measure=(value:string)=>Array.from(segmenter.segment(value)).length;
  const input='천천히 생각하고 함께 결정해요\n\n👨‍👩‍👧‍👦 가족과 시간을 보내요';
  const lines=wrapArtifactText(input,8,measure);
  expect(lines.join('').replace(/\s/g,'')).toBe(input.replace(/\s/g,''));
  expect(lines).toContain('');expect(lines.some(line=>line.includes('👨‍👩‍👧‍👦'))).toBe(true);
  expect(lines.every(line=>measure(line)<=8)).toBe(true);
});
it('breaks a long word without silently dropping any characters',()=>{
  const value='a'.repeat(300);const lines=wrapArtifactText(value,20,text=>text.length);
  expect(lines.join('')).toBe(value);expect(lines.every(line=>line.length<=20)).toBe(true);
});
/* THE BUMP NEVER RAISES A FLOOR (founder, 2026-10-18, "very slightly bigger"):
   the fits start ~6% higher and still reach the floors they reached before,
   so nothing that fitted stops fitting. */
it('starts the fits higher and still ends them on the old floors',()=>{
  const principle=fitSizes('principle'),held=fitSizes('held');
  expect(principle[0]).toBe(70);expect(principle.at(-1)).toBe(36);expect(principle).toContain(66);
  expect(held[0]).toBe(51);expect(held.at(-1)).toBe(28);
  for(const sizes of [principle,held]){
    expect([...sizes].sort((a,b)=>b-a)).toEqual(sizes);
    for(let i=1;i<sizes.length;i++)expect(sizes[i-1]!-sizes[i]!).toBeLessThanOrEqual(2);
  }
});
it('evens centred lines without adding one, and never breaks a word to do it',()=>{
  const measure=(value:string)=>value.length;
  expect(wrapArtifactText('빠른 길보다 오래 남는 길을 골라요',16,measure)).toEqual(['빠른 길보다 오래 남는 길을','골라요']);
  expect(balanceArtifactText('빠른 길보다 오래 남는 길을 골라요',16,measure)).toEqual(['빠른 길보다 오래','남는 길을 골라요']);
  expect(balanceArtifactText('a extraordinarily b',16,measure).join(' ')).toBe('a extraordinarily b');
  expect(balanceArtifactText('one',16,measure)).toEqual(['one']);
});

it('fits tall and wide photo-only cards without cropping a screenshot',()=>{
  expect(fitSharePhoto(400,800,792,448)).toEqual({width:224,height:448});
  expect(fitSharePhoto(1600,800,792,448)).toEqual({width:792,height:396});
});
