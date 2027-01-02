// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): `fetch` answers for the list of chats a
 * page at a time, and jsdom has no `IntersectionObserver`, so the end of the
 * list is said to be seen by hand. The real list, its memory of how far it was
 * read and the real URL and owner checks run. */
import {act} from 'react';
import {createRoot,type Root} from 'react-dom/client';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {ConversationsOverlay} from '../src/components/ConversationsOverlay';
import type {ListViewState} from '../src/lib/list-view-state';
let root:Root,host:HTMLDivElement,seen:(()=>void)|null,view:ListViewState,calls:URL[],fail:boolean;
const id=(n:number)=>`chat-${String(n).padStart(3,'0')}`;
/* Seventy chats, the newest first, as the server lists them. */
const all=Array.from({length:70},(_,n)=>({id:id(n),profileId:'noah',revision:2,updatedAt:new Date(Date.UTC(2026,9,23)-n*3_600_000).toISOString(),preview:`Talk ${n}.`}));
const rows=()=>host.querySelectorAll('.waka-thread-row').length;
const mount=()=>act(async()=>root.render(<ConversationsOverlay locale="ko-KR" profileId="noah" title="지난 대화" viewState={view} onBack={()=>{}} onOpen={()=>{}}/>));
const reachEnd=()=>act(async()=>seen?.());
beforeEach(()=>{(globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;calls=[];seen=null;fail=false;view={query:'',category:null,scrollTop:0};
  vi.stubGlobal('IntersectionObserver',class{constructor(private told:(rows:Array<{isIntersecting:boolean}>)=>void){}observe(){seen=()=>this.told([{isIntersecting:true}]);}disconnect(){seen=null;}unobserve(){}});
  vi.stubGlobal('fetch',vi.fn(async(input:string)=>{const url=new URL(String(input),'http://waka.test');calls.push(url);if(fail)return new Response('{}',{status:500});
    const before=url.searchParams.get('before'),from=before?all.findIndex(row=>row.id===before)+1:0,limit=Number(url.searchParams.get('limit'));
    return new Response(JSON.stringify({profileId:'noah',generationEnabled:true,conversations:all.slice(from,from+limit),more:from+limit<all.length}),{status:200,headers:{'Content-Type':'application/json'}});}));
  host=document.createElement('div');document.body.append(host);root=createRoot(host);});
afterEach(async()=>{await act(async()=>root.unmount());host.remove();vi.unstubAllGlobals();});
it('reads the first chats, then the ones after them as the end comes near, each once',async()=>{
  await mount();expect(rows()).toBe(30);expect(calls).toHaveLength(1);
  await reachEnd();expect(rows()).toBe(60);expect(calls[1]!.searchParams.get('before')).toBe(id(29));
  await reachEnd();expect(rows()).toBe(70);
  expect(seen,'an end with nothing after it is still watched').toBeNull();expect(calls).toHaveLength(3);
  expect(new Set([...host.querySelectorAll('.waka-thread-row')].map(row=>row.textContent)).size).toBe(70);
});
it('comes back as far down as it had been read',async()=>{
  await mount();await reachEnd();await act(async()=>root.render(null));await mount();
  expect(rows()).toBe(60);expect(calls.at(-1)!.searchParams.get('limit')).toBe('60');
});
it('keeps what is listed when the next ones do not come, and asks again on a press',async()=>{
  await mount();fail=true;await reachEnd();expect(rows()).toBe(30);
  const again=[...host.querySelectorAll('button')].find(row=>row.textContent==='다시 시도')!;expect(again).toBeTruthy();
  await reachEnd();expect(calls).toHaveLength(2);
  fail=false;await act(async()=>again.click());expect(rows()).toBe(60);
});

const reply=(conversations:typeof all,more=false)=>new Response(JSON.stringify({profileId:'noah',generationEnabled:true,conversations,more}),{status:200,headers:{'Content-Type':'application/json'}});
async function typeSearch(query:string){
  if(!host.querySelector('input'))await act(async()=>host.querySelector<HTMLButtonElement>('.waka-days-find-open')!.click());
  await act(async()=>{
    const input=host.querySelector('input')!;Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(input,query);input.dispatchEvent(new Event('input',{bubbles:true}));
  });
  await act(async()=>{await new Promise(resolve=>setTimeout(resolve,220));});
}
it('keeps the exact search on later pages and restores the full selected search on returning',async()=>{
  const matches=all.filter((_,n)=>n%2===1);
  vi.stubGlobal('fetch',vi.fn(async(input:string)=>{
    const url=new URL(String(input),'http://waka.test');calls.push(url);
    const q=url.searchParams.get('q'),before=url.searchParams.get('before');
    if(!q)return reply(all.slice(0,30),true);
    expect(q).toBe('forest');
    return before?reply(matches.slice(2)):reply(matches.slice(0,2),true);
  }));
  await mount();await typeSearch('forest');expect(rows()).toBe(2);
  await reachEnd();expect(calls.at(-1)!.searchParams.get('q')).toBe('forest');expect(calls.at(-1)!.searchParams.get('before')).toBe(matches[1]!.id);expect(rows()).toBe(35);
  expect(view.archivePages).toBeUndefined();expect(view.searchPages).toBe(2);
  await act(async()=>root.render(null));await mount();expect(rows()).toBe(35);
  expect(calls.at(-1)!.searchParams.get('q')).toBe('forest');
});
it.each(['success','failure'])('ignores an obsolete older-page %s even after returning to the same history',async(kind)=>{
  let release:(body:Response)=>void=()=>{},signal:AbortSignal|undefined,held=false;
  vi.stubGlobal('fetch',vi.fn(async(input:string,init?:RequestInit)=>{
    const url=new URL(String(input),'http://waka.test');calls.push(url);
    if(url.searchParams.get('q'))return reply([all[0]!]);
    if(url.searchParams.has('before')&&!held){
      held=true;signal=init?.signal??undefined;return new Promise<Response>(done=>{release=done;});
    }
    const before=url.searchParams.get('before'),from=before?all.findIndex(row=>row.id===before)+1:0;
    return reply(all.slice(from,from+30),from+30<all.length);
  }));
  await mount();await reachEnd();expect(held).toBe(true);
  await typeSearch('forest');expect(rows()).toBe(1);
  await typeSearch('');expect(rows()).toBe(30);
  await act(async()=>release(kind==='failure'?new Response('{}',{status:500}):reply([{...all[31]!,id:'old-only',preview:'obsolete page'}],false)));
  expect(signal?.aborted).toBe(true);expect(rows()).toBe(30);expect(host.textContent).not.toContain('obsolete page');expect(host.textContent).not.toContain('다시 시도');
  await reachEnd();expect(rows()).toBe(60);
});
