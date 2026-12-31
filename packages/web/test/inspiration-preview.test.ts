/** WHAT THIS MOCKS, AND WHY (gate G6): nothing. The same label builder is
 * used by the ground, newly saved detail and search results. */
import { expect, it } from 'vitest';
import {calledOnList,inspirationPreview, shownPreview,linkCalls,besideAddress} from '../src/lib/inspiration-preview';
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
  for(const theirs of [`${at} 다시 읽기`,`다시 읽기 ${at}`])expect(inspirationPreview(theirs,link)).toBe('다시 읽기');
  for(const theirs of [`${at}좋다`,'A plain thought'])expect(inspirationPreview(theirs,link)).toBe(theirs);
  expect(inspirationPreview(`${at} 🌊`,link)).toBe('🌊');
  /* no title yet: the site it goes to, not the whole address (2026-12-28, a list row; before, the address stayed) */
  for(const label of ['example.test','www.example.test'])expect(inspirationPreview(at,[{type:'link',label}]),label).toBe(label);
  expect(inspirationPreview(at,[{type:'link',label:at}])).toBe(at);
  expect(inspirationPreview(`${at} 다시 읽기`,[{type:'link',label:'example.test'}])).toBe('다시 읽기');
  expect(inspirationPreview(at,[])).toBe(at);
});
it('calls a link by its title, else its site, wherever it is quoted, with or without what is attached to it',()=>{
  const at='https://www.example.test/a/long/path?from=share';
  expect(linkCalls(at,[{type:'link',label:'A place to think'}])).toBe('A place to think');
  expect(linkCalls(at,[{type:'link',label:'www.example.test'}])).toBe('www.example.test');
  expect(linkCalls(at)).toBe('example.test');
  for(const theirs of ['A plain thought',''])expect(linkCalls(theirs)).toBe(theirs);
  expect(linkCalls(`${at} 다시 읽기`)).toBe('다시 읽기');
});

/* 2026-12-28, seven months of use: WAKA's bubble said "…제일 좋았다 https://…". The same cases stand in both halves. */
it('quotes their words without the address pasted beside them', () => {
  const at = 'https://example.test/a/b?c=1';
  for (const [text, said] of [
    [`종이 넘기는 소리가 제일 좋았다\n${at}`, '종이 넘기는 소리가 제일 좋았다'], [`종이 넘기는 소리가 제일 좋았다 ${at}`, '종이 넘기는 소리가 제일 좋았다'],
    [`${at} 다시 읽기`, '다시 읽기'], [`${at}\n\n다시 읽기`, '다시 읽기'], [`첫 줄\n${at}\n끝 줄`, '첫 줄\n끝 줄'], [`A shop that never opens. (${at})`, 'A shop that never opens.'],
    [`두 개 ${at} https://other.test/x`, '두 개'], [`🌊 ${at}`, '🌊'], ['쉬는 법 www.example.test/rest', '쉬는 법'], [`길게 쓴 글 https://example.test/a…`, '길게 쓴 글'],
  ] as const) expect(besideAddress(text), text).toBe(said);
});
it('leaves an address that is what the sentence says, and never empties one', () => {
  const at = 'https://example.test/a';
  for (const text of [`제일 좋은 곳은 ${at}`, `나중에 읽을 것:\n${at}`, `Read this at ${at}`, `The best one is ${at}.`, `${at} 에서 봤다`, `${at}에서 봤다`, `${at} is the whole idea`,
    `어제 ${at} 읽고 잤다`, at, '주소가 없는 말', '', '  들여 쓴 말 ']) expect(besideAddress(text), text).toBe(text);
});

/* 2026-12-31: a moment saved in a talk stood in 내 영감 as "빈 메모". */
it('a moment with no words says when it was pressed, and its session where no name stands over it', () => {
  const save = { preview: 'Inspiration', attachments: [], fromProgram: { title: '작은 배로 시작하기', at: new Date(2026, 11, 31, 14, 15).toISOString() } };
  expect(calledOnList('ko-KR', save)).toBe('오후 2:15에 저장한 순간');
  expect(calledOnList('ko-KR', save, true)).toBe('작은 배로 시작하기 · 오후 2:15에 저장한 순간');
  expect(calledOnList('en-US', save, true)).toBe('작은 배로 시작하기 · Saved moment, 2:15 PM');
  expect(calledOnList('ko-KR', { ...save, fromProgram: undefined })).toBe('저장한 순간');
  /* Words or a picture put into it later are what it is called by. */
  expect(calledOnList('ko-KR', { ...save, preview: '옆자리 사람' })).toBe('옆자리 사람');
  expect(calledOnList('ko-KR', { ...save, preview: 'Photo', attachments: [{ type: 'image', label: 'a.jpg' }] })).toBe('사진');
});
