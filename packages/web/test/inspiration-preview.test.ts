/** WHAT THIS MOCKS, AND WHY (gate G6): nothing. The same label builder is
 * used by the ground, newly saved detail and search results. */
import { expect, it } from 'vitest';
import {inspirationPreview, shownPreview,linkCalls} from '../src/lib/inspiration-preview';
it('preserves authored text rather than replacing it with a model reading',()=>{
  expect(inspirationPreview('My own words',[{type:'image',label:'private-file.png'}])).toBe('My own words');
});
it('summarizes media counts without showing filenames or object identifiers',()=>{
  expect(inspirationPreview('',Array.from({length:3},()=>({type:'image' as const,label:'object-key'})))).toBe('3 photos');
  expect(inspirationPreview('',[{type:'audio',label:'abcd.webm'},{type:'image',label:'abcd.png'}])).toBe('Photo · Recording');
});
it('uses a link title or hostname and never leaves an empty capture label',()=>{
  expect(inspirationPreview('',[{type:'link',label:'A place to think'}])).toBe('A place to think');
  expect(inspirationPreview('',[{type:'link',label:'https://example.test/long/path'}])).toBe('example.test');
  expect(inspirationPreview('',[])).toBe('Inspiration');
});
/* 2026-12-28: a pasted address stood as the person's words wherever the save was quoted. */
it('says a save that is only a link by its title once that is known, and never over words of theirs',()=>{
  const link=[{type:'link' as const,label:'A place to think'}],at='https://example.test/long/path';
  expect(inspirationPreview(at,link)).toBe('A place to think');
  expect(inspirationPreview(`${at}…`,link),'the list clips a long one').toBe('A place to think');
  expect(shownPreview('ko-KR',inspirationPreview(at,link),link)).toBe('A place to think');
  for(const theirs of [`${at} 다시 읽기`,`다시 읽기 ${at}`,`${at}좋다`,`${at} 🌊`,'A plain thought'])expect(inspirationPreview(theirs,link)).toBe(theirs);
  /* no title yet: the site it goes to, not the whole address (2026-12-28, a list row; before, the address stayed) */
  for(const label of ['example.test','www.example.test'])expect(inspirationPreview(at,[{type:'link',label}]),label).toBe(label);
  expect(inspirationPreview(at,[{type:'link',label:at}])).toBe(at);
  expect(inspirationPreview(`${at} 다시 읽기`,[{type:'link',label:'example.test'}])).toBe(`${at} 다시 읽기`);
  expect(inspirationPreview(at,[])).toBe(at);
});
it('calls a link by its title, else its site, wherever it is quoted, with or without what is attached to it',()=>{
  const at='https://www.example.test/a/long/path?from=share';
  expect(linkCalls(at,[{type:'link',label:'A place to think'}])).toBe('A place to think');
  expect(linkCalls(at,[{type:'link',label:'www.example.test'}])).toBe('www.example.test');
  expect(linkCalls(at)).toBe('example.test');
  for(const theirs of [`${at} 다시 읽기`,'A plain thought',''])expect(linkCalls(theirs)).toBe(theirs);
});
