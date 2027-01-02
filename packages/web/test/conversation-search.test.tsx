// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): `fetch` returns profile-owned history
 * and holds search responses. Real ConversationsOverlay and API URL/owner
 * validation run; stale requests deliberately ignore AbortSignal in this seam. */
import {readFileSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ConversationsOverlay } from '../src/components/ConversationsOverlay';
let root:Root,host:HTMLDivElement;
const back=vi.fn(),open=vi.fn();
const calls:Array<{url:string;resolve:(value:Response)=>void}>=[];
const row={id:'chat',profileId:'noah',revision:2,updatedAt:'2026-10-23T00:00:00Z',preview:'Planning a walk'};
function answer(index:number,rows:unknown[]){calls[index]!.resolve(new Response(JSON.stringify({profileId:'noah',generationEnabled:false,conversations:rows}),{status:200,headers:{'Content-Type':'application/json'}}));}
async function search(query:string){
 /* Search is a glyph until it is asked for (2026-12-27): pressed first. */
 if(!host.querySelector('input'))await act(async()=>host.querySelector<HTMLButtonElement>('.waka-days-find-open')!.click());
 await act(async()=>{
 const input=host.querySelector('input')!;Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(input,query);input.dispatchEvent(new Event('input',{bubbles:true}));
});await act(async()=>{await vi.advanceTimersByTimeAsync(201);});}
beforeEach(async()=>{(globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;vi.useFakeTimers();calls.length=0;back.mockClear();open.mockClear();
 vi.stubGlobal('fetch',vi.fn((url:string)=>new Promise<Response>(resolve=>calls.push({url:String(url),resolve}))));
 host=document.createElement('div');document.body.append(host);root=createRoot(host);
 await act(async()=>root.render(<ConversationsOverlay locale="en-US" profileId="noah" title="Noah’s chats" onBack={back} onOpen={open}/>));
 await act(async()=>answer(0,[row]));
});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.useRealTimers();vi.unstubAllGlobals();});
it('keeps recognizable titles with matching message snippets and ignores stale search responses',async()=>{
 await search('purple umbrella');expect(calls[1]!.url).toContain('profile=noah&q=purple%20umbrella');
 await search('forest');
 await act(async()=>answer(2,[{...row,match:'A later message about the forest path.'}]));
 expect(host.textContent).toContain('Planning a walk');expect(host.textContent).toContain('forest path');
 await act(async()=>answer(1,[]));expect(host.textContent).toContain('forest path');
 await search('absent');await act(async()=>answer(3,[]));expect(host.textContent).toContain('No matches.');
 await search('');await act(async()=>answer(4,[row]));expect(calls[4]!.url).not.toContain('&q=');expect(host.textContent).toContain('Planning a walk');
});
it('the phrase as typed comes first, and a chat with only its words says so',async()=>{
 await search('forest walk');
 await act(async()=>answer(1,[{...row,id:'exact',preview:'Exact one',updatedAt:'2026-01-05T09:00:00Z'},{...row,id:'apart',preview:'Apart one',updatedAt:'2026-02-05T09:00:00Z',foundBy:'words'}] as never));
 const text=host.textContent!;expect(text.indexOf('Exact one')).toBeLessThan(text.indexOf('Has all the words'));expect(text.indexOf('Has all the words')).toBeLessThan(text.indexOf('Apart one'));
});
it('a phone cannot drag the list of chats sideways: the ground under its foot is wider than it',()=>{
 const css=readFileSync(resolve(dirname(fileURLToPath(import.meta.url)),'../src/styles/chat.css'),'utf8');
 expect(css).toMatch(/chat-list-bar::before \{[^}]*inset: calc\(-1 \* var\(--sp-32\)\) 0 calc/);
 expect(css).toMatch(/chat-list-head > \.waka-days-find-open \{ margin: 0;/);
});

it('Escape leaves the search first, restoring focus to the search door',async()=>{
 await search('forest'); await act(async()=>answer(1,[{...row,match:'forest'}]));
 const field=host.querySelector<HTMLInputElement>('.waka-over-search')!;
 field.focus();
 await act(async()=>field.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})));
 expect(back).not.toHaveBeenCalled();
 expect(host.querySelector('.waka-over-search')).toBeNull();
 await act(async()=>{await vi.advanceTimersByTimeAsync(201);});
 await act(async()=>answer(2,[row]));
 const door=host.querySelector<HTMLButtonElement>('.waka-days-find-open')!;
 expect(document.activeElement).toBe(door);
 await act(async()=>door.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true})));
 expect(back).toHaveBeenCalledOnce();
});

it('shows each opening once, but keeps useful distinct matching words on their own line',async()=>{
 await search('garden');
 const different='A later garden idea with enough context to choose the right conversation.';
 await act(async()=>answer(1,[
  {...row,id:'same-ko',preview:'정원에 관한 생각',match:'정원에 관한 생각'},
  {...row,id:'same-en',preview:'**A garden**\n walk',match:'A garden   walk'},
  {...row,id:'later',preview:'Planning a walk',match:different},
  {...row,id:'longer',preview:'A garden',match:'A garden with a bench and a pond'},
 ]));
 const result=(id:string)=>host.querySelector(`[data-chat-row="${id}"]`)!;
 for(const id of ['same-ko','same-en']){
  expect(result(id).querySelector('.waka-list-rest')).toBeNull();
  expect(result(id).querySelector('.waka-list-meta')?.textContent).toBe(result(id).querySelector('.waka-list-date')?.textContent);
 }
 for(const [id,words] of [['later',different],['longer','A garden with a bench and a pond']]){
  const excerpt=result(id!).querySelector('.waka-list-rest')!;
  expect(excerpt.textContent).toBe(words);
  expect(excerpt.parentElement).toBe(result(id!));
  expect(result(id!).querySelector('.waka-list-meta')?.textContent).toBe(result(id!).querySelector('.waka-list-date')?.textContent);
 }
});

it('carries only a verified current search result position into the transcript',async()=>{
 await search('forest');
 await act(async()=>answer(1,[{...row,match:'A later message about the forest',matchPosition:2}]));
 await act(async()=>host.querySelector<HTMLButtonElement>('.waka-thread-row')!.click());
 expect(open).toHaveBeenLastCalledWith(row.id,2);
 await search('');await act(async()=>answer(2,[row]));
 await act(async()=>host.querySelector<HTMLButtonElement>('.waka-thread-row')!.click());
 expect(open).toHaveBeenLastCalledWith(row.id);
});
