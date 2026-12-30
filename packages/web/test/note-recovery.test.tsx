// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): `lib/data` supplies profile-scoped notes
 * and `lib/api` holds roster loading and records writes. `lib/api/principles`
 * supplies the unrelated reading; `lib/auth-context` supplies a human owner.
 * `helpers/render-home` and `helpers/canvas-stub` supply canvas/clock. Real Home, router, archive,
 * textarea events and localStorage run through a full unmount/remount. One
 * test replaces global `fetch`, to read what the shell itself sends. */
import { act } from 'react';
import { useLocation } from 'react-router-dom';
import { beforeAll, beforeEach, afterEach, expect, it, vi } from 'vitest';
import { mountWorld, dataMockFrom, apiMockFrom, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { updateInspiration } from '../src/lib/api';
import { readNoteEdit, writeNoteEdit, clearNoteEdit } from '../src/lib/note-edit-drafts';

const S = vi.hoisted(() => ({ agent: 'profile-viewer', text: 'Original saved text.',
  holdRoster: false, release: null as null | (() => void), reads: [] as string[] }));
const FACTS = { inspirations: [], groups: [] };
vi.mock('../src/lib/api/principles', async original => ({ ...await original<typeof import('../src/lib/api/principles')>(),
  fetchPrincipleRead: async () => ({ principles: [], status: { phase: 'ready', eligible: false } }),
}));
vi.mock('../src/lib/data', async original => ({ ...await original<typeof import('../src/lib/data')>(),
  ...dataMockFrom({ inspirations: [], groups: [] }),
  loadInspirations: async (profile?: string) => dataMockFrom({inspirations:(profile??VIEWER_ID)===S.agent?[{id:'agent-note',text:S.text,daysAgo:1}]:[],groups:[]}).loadInspirations(),
  loadInspiration: async (id: string, profile?: string) => {
    S.reads.push(profile ?? VIEWER_ID);
    if((profile??VIEWER_ID) !== S.agent) throw new Error('Wrong owner');
    return dataMockFrom({inspirations:[{id:'agent-note',text:S.text,daysAgo:1}],groups:[]}).loadInspiration(id);
  },
}));
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom({ inspirations: [], groups: [] }),
  fetchProfiles: async () => { if(S.holdRoster) await new Promise<void>(resolve => { S.release=resolve; });
    return [{id:S.agent,type:'agent',name:'Noah',createdAt:'2026-08-01T00:00:00Z',hasInspirations:true}]; },
  fetchPrinciples: async () => [], updateInspiration: vi.fn(async (_id, patch) => { S.text=patch.text; }),
}));
vi.mock('../src/lib/auth-context', async original => {
  const auth={status:'authenticated',account:{id:'owner',email:'owner@example.test'},profile:{id:VIEWER_ID,name:'Me',type:'human'},profiles:[]};
  return {...await original<typeof import('../src/lib/auth-context')>(),useOptionalAuth:()=>auth,useAuth:()=>auth};
});
let world: MountedWorld, location: ReturnType<typeof useLocation>;
function RouterProbe(){location=useLocation();return null;}
const scope={accountId:'owner',profileId:S.agent};
const url=()=>`/?open=saves&note=agent-note`;
const page=()=>world.container.querySelector<HTMLTextAreaElement>('textarea.waka-note-page');
async function settle(){for(let i=0;i<8;i++){await world.step(100);await act(async()=>{await vi.advanceTimersByTimeAsync(100);});}}
async function boot(){world=await mountWorld(FACTS,{initialEntries:[url()],routerTools:<RouterProbe/>});await settle();}
async function edit(text:string){await act(async()=>{Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(page(),text);page()!.dispatchEvent(new Event('input',{bubbles:true}));});}
beforeAll(()=>{installCanvasStub();setViewport(1280,900);(globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;});
beforeEach(()=>{localStorage.clear();S.text='Original saved text.';S.holdRoster=false;S.release=null;S.reads=[];vi.mocked(updateInspiration).mockReset().mockImplementation((async(_id:string,patch:{text:string})=>{S.text=patch.text;}) as never);vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});});
afterEach(()=>{world?.unmount();vi.useRealTimers();});
it('recovers personal note edits after reload without moving their memory owner',async()=>{
  await boot();
  expect(new URLSearchParams(location.search).get('note')).toBe('agent-note');
  expect(page()?.value).toBe(S.text);expect(S.reads).toEqual([S.agent]);
  await edit('Edited words survive refresh.');
  expect(readNoteEdit(scope,'agent-note')?.text).toBe('Edited words survive refresh.');
  world.unmount();await boot();
  expect(page()?.value).toBe('Edited words survive refresh.');
  expect(new URLSearchParams(location.search).get('note')).toBe('agent-note');
  expect(vi.mocked(updateInspiration)).not.toHaveBeenCalled();
  const save=world.container.querySelector<HTMLButtonElement>('button.waka-dock-save');
  await act(async()=>save!.click());await settle();
  expect(S.text).toBe('Edited words survive refresh.');
  expect(readNoteEdit(scope,'agent-note')).toBeNull();
  /* No idle "Saved" since 2026-11-12; a saved note says nothing. */
  expect(world.container.textContent).not.toContain('Unsaved changes');
});
it('does not recover another profile or other-account drafts and warns about changed server text',async()=>{
  writeNoteEdit({accountId:'other',profileId:S.agent},'agent-note',S.text,'PRIVATE',null);
  writeNoteEdit({accountId:'owner',profileId:'anotherone'},'agent-note',S.text,'SIBLING',null);
  await boot();expect(page()?.value).toBe(S.text);world.unmount();
  writeNoteEdit(scope,'agent-note',S.text,'Recovered local edit',null);S.text='Changed elsewhere';
  await boot();/* REPLACES the field holding only this device's words (2026-12-29): saving it wrote over the other's. */
  expect(page()?.value).toBe('Recovered local edit\n\nChanged elsewhere');
  expect(world.container.textContent).toContain('changed on another device');
  await act(async()=>page()!.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));await settle();
  expect(vi.mocked(updateInspiration)).not.toHaveBeenCalled();
});
it('names the human memory as the capture destination after a cold load',async()=>{
  world=await mountWorld(FACTS,{initialEntries:['/?compose=1'],routerTools:<RouterProbe/>});await settle();
  expect(world.container.querySelector('.jar-inspiration-composer .waka-compose-day')?.textContent).toMatch(/^[A-Z][a-z]{2} \d+, \d+:\d\d [AP]M$/); // your own wall: the day alone, no agent named
  expect(new URLSearchParams(location.search).get('compose')).toBe('1');
});
it('refuses another tab’s overwrite and preserves newer words when an older save finishes',()=>{
  const first=writeNoteEdit(scope,'agent-note','base','first',null)!;
  const next=writeNoteEdit(scope,'agent-note','base','newer',first.revision)!;
  clearNoteEdit(scope,'agent-note',first.revision);
  expect(readNoteEdit(scope,'agent-note')).toEqual(next);
  expect(()=>writeNoteEdit(scope,'agent-note','base','stale',first.revision)).toThrow();
});

/* WALKED WITH THINGS GOING WRONG (2026-12-29): an edit that could not go stood
   on "couldn't save" until pressed, and the note could not be left at all; and
   an edit made on two devices kept only the later one. */
const { ApiError } = await import('../src/lib/api/http');
const keep=()=>act(async()=>world.container.querySelector<HTMLButtonElement>('button.waka-dock-save')!.click());
it('an edit that could not go says so once, goes again by itself, and lets the page be left',async()=>{
  await boot();
  vi.mocked(updateInspiration).mockRejectedValue(new ApiError({status:502,message:'x'}));
  await edit('Written in a full hall.');await keep();await settle();
  expect(world.container.textContent).toContain('It will send itself');
  expect(readNoteEdit(scope,'agent-note')).toMatchObject({text:'Written in a full hall.',send:S.agent});
  await act(async()=>page()!.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));await settle();
  expect(page(),'nobody is held on the page').toBeNull();
  world.unmount();await boot();
  expect(page()?.value).toBe('Written in a full hall.');
});
it('pressed again while it is still being sent, the page lets go and the words wait',async()=>{
  await boot();vi.mocked(updateInspiration).mockReturnValue(new Promise(()=>undefined) as never);
  await edit('Never answered.');await keep();await settle();
  await act(async()=>page()!.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));await settle();
  expect(page()).toBeNull();expect(readNoteEdit(scope,'agent-note')).toMatchObject({text:'Never answered.',send:S.agent});
});
it('still on the page when the network is back, it is saved with nobody pressing',async()=>{
  await boot();
  vi.mocked(updateInspiration).mockRejectedValueOnce(new ApiError({status:0,message:'x'}));
  await edit('Once more.');await keep();await settle();
  await act(async()=>{window.dispatchEvent(new Event('online'));});await settle();
  expect(S.text).toBe('Once more.');expect(world.container.textContent).not.toContain('It will send itself');
  expect(readNoteEdit(scope,'agent-note')).toBeNull();
});
it('changed on another device meanwhile: nothing is overwritten and both stand in the field',async()=>{
  await boot();
  vi.mocked(updateInspiration).mockImplementationOnce(async()=>{S.text='From the other phone.';throw new ApiError({status:409,code:'changed_elsewhere',message:'x'});});
  await edit('From this one.');await keep();await settle();
  expect(vi.mocked(updateInspiration).mock.calls[0]![1]).toEqual({text:'From this one.',was:'Original saved text.'});
  expect(page()?.value).toBe('From this one.\n\nFrom the other phone.');
  expect(world.container.textContent).toContain('changed on another device');
  await keep();await settle();
  expect(vi.mocked(updateInspiration).mock.calls[1]![1]).toEqual({text:'From this one.\n\nFrom the other phone.',was:'From the other phone.'});
});
it('the shell sends what waits, over the words it began from, and never words nobody saved',async()=>{
  const { flushNoteEdits, noteEditsWaiting, sendNoteEditLater } = await import('../src/lib/note-edit-drafts');
  writeNoteEdit(scope,'typed-only','a','half a thought',null);
  const row=writeNoteEdit(scope,'agent-note','base','final',null)!;sendNoteEditLater(scope,'agent-note',row.revision);
  writeNoteEdit({accountId:'other',profileId:'x'},'theirs','a','b',null);
  expect(noteEditsWaiting('owner')).toBe(1);
  /* No home stands here, so none asks again over changed words (`still-days`). */
  (await import('../src/lib/still-days')).forgetStill();
  const sent=vi.fn(async()=>new Response('{"inspiration":{"id":"agent-note"}}',{status:200,headers:{'content-type':'application/json'}}));
  vi.stubGlobal('fetch',sent);
  try{await flushNoteEdits('owner',new AbortController().signal);}finally{vi.unstubAllGlobals();}
  expect(sent).toHaveBeenCalledOnce();
  expect(JSON.parse(String((sent.mock.calls[0] as unknown as [string,RequestInit])[1].body))).toEqual({text:'final',was:'base'});
  expect(readNoteEdit(scope,'agent-note')).toBeNull();expect(readNoteEdit(scope,'typed-only')?.text).toBe('half a thought');
});

it('the note was deleted on another device: the words written in it become a note of their own, once, and the page lets go',async()=>{
  const {weekOutboxWaiting}=await import('../src/lib/week-outbox');
  await boot();
  vi.mocked(updateInspiration).mockRejectedValue(new ApiError({status:404,message:'x'}));
  await edit('Written in a note that is gone.');
  const {revision}=readNoteEdit(scope,'agent-note')!;
  await keep();await settle();
  expect(page()).toBeNull();
  expect(world.container.textContent).toContain('Your words become a new one.');
  expect(weekOutboxWaiting(scope)).toBe(1);
  const line=Object.values({...localStorage}).find(raw=>raw.includes(revision))!;
  expect(line,'the line does not hold them under the edit’s own id').toContain('Written in a note that is gone.');
  expect(readNoteEdit(scope,'agent-note')).toBeNull();
});

it('an edit too long to be one note says so, nothing is sent, and the page can be left with the words still here',async()=>{
  await boot();const long='가'.repeat(8_193);await edit(long);
  expect(world.container.textContent).toContain('Too long for one inspiration. Save it in two parts.');
  await act(async()=>page()!.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})));await settle();
  expect(page()).toBeNull();expect(vi.mocked(updateInspiration)).not.toHaveBeenCalled();
  expect(readNoteEdit(scope,'agent-note')?.text).toBe(long);
});

/* AN EDIT THAT WAITED, AND THEN MET ANOTHER ONE (2026-12-29): it stopped being
   sent with no word, and signing out deleted it. */
const waits=async(id='agent-note',profileId=S.agent)=>{const m=await import('../src/lib/note-edit-drafts');const own={accountId:'owner',profileId};
  const row=writeNoteEdit(own,id,'Original saved text.','Written with no network.',null)!;m.sendNoteEditLater(own,id,row.revision);return m;};
const answers=(status:number,code?:string)=>vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({error:'x',code}),{status,headers:{'content-type':'application/json'}})));
it.each([[409,'changed_elsewhere'],[400,undefined]] as const)('answered %i while it waited: it is kept for a look through signing out, WAKA says so on home, and it opens on that note until it is saved',async(status,code)=>{
  const {flushNoteEdits,noteEditsWaiting,editToLookAt}=await waits();writeNoteEdit(scope,'typed-only','a','half a thought',null);
  answers(status,code);try{await flushNoteEdits('owner',new AbortController().signal);}finally{vi.unstubAllGlobals();}
  expect(noteEditsWaiting('owner')).toBe(0);expect(editToLookAt('owner')).toEqual({profileId:S.agent,id:'agent-note'});
  const {clearUnsentDrafts}=await import('../src/lib/draft-eviction');await clearUnsentDrafts(scope);
  expect(readNoteEdit(scope,'agent-note')?.text).toBe('Written with no network.');expect(readNoteEdit(scope,'typed-only'),'words nobody saved still go').toBeNull();
  if(status===409)S.text='From the other phone.';
  world=await mountWorld(FACTS,{initialEntries:['/'],routerTools:<RouterProbe/>});await settle();
  const said=world.container.querySelector('[data-refused]');expect(said?.querySelector('.jar-char-bubble-reading')?.textContent).toBe('One didn’t save,\nbut it’s all still here.');
  await act(async()=>world!.container.querySelector<HTMLButtonElement>('.waka-under button')!.click());await settle();
  expect(new URLSearchParams(location.search).get('note')).toBe('agent-note');
  expect(page()?.value).toBe(status===409?'Written with no network.\n\nFrom the other phone.':'Written with no network.');
  await keep();await settle();expect(editToLookAt('owner')).toBeNull();expect(world.container.querySelector('[data-refused]')).toBeNull();
});
