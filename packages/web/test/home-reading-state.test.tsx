// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY: `lib/data` holds the owned reading response pending;
 * `lib/api` supplies unrelated reads and refuses regeneration. `lib/auth-context`
 * states the owner. `helpers/canvas-stub` and `helpers/render-home` replace
 * drawing/time, not Home's loader or UI. Timeout cases fake only timers.
 * Assertions use the current personal wall, not the hidden agent's column.
 * No database, model or real account is used. */
import {act} from 'react';
import {afterEach,beforeAll,beforeEach,expect,it,vi} from 'vitest';
import {installCanvasStub,setViewport} from './helpers/canvas-stub';
import {apiMockFrom,closeOverlay,dataMockFrom,mountWorld,VIEWER_ID,type MountedWorld, keepBox} from './helpers/render-home';
import type {TopOfMind} from '../src/lib/data';
import {profileStorageKey} from '../src/lib/profile-storage';
import {t} from '../src/lib/i18n';
import {rememberImportAnswer} from '../src/lib/day-one-import-state';
const facts=vi.hoisted(()=>({inspirations:[{id:'source-one',text:'A synthetic source',daysAgo:0}],groups:[]}));
const reads=vi.hoisted(()=>({owner:'profile-viewer',datedAt:null as number|null,requests:[] as Array<{profile?:string;signal?:AbortSignal;resolve:(value:TopOfMind|null)=>void;reject:(reason:Error)=>void}>}));
vi.mock('../src/lib/api',async original=>({...await original<typeof import('../src/lib/api')>(),...apiMockFrom(facts),refreshTopOfMind:vi.fn(),fetchInspirationProcessing:vi.fn(),fetchPrincipleStatus:vi.fn()}));
vi.mock('../src/lib/auth-context',async original=>({...await original<typeof import('../src/lib/auth-context')>(),useOptionalAuth:()=>({status:'authenticated',account:{id:'owner',email:'owner@example.test'},profile:{id:reads.owner,name:'Owner',type:'human'},profiles:[]})}));
vi.mock('../src/lib/data',async original=>{const fixture=dataMockFrom(facts);return {...await original<typeof import('../src/lib/data')>(),...fixture,
  // The shared fixture is deliberately historical; the processing matrix asks about actual today/yesterday.
  loadInspirations:async()=>{const result=await fixture.loadInspirations();const at=reads.datedAt;return at===null?result:{...result,inspirations:result.inspirations.map(row=>{const days=facts.inspirations.find(one=>one.id===row.id)?.daysAgo??0;return {...row,capturedMs:at-days*86400000,updatedMs:at-days*86400000};})};},
  loadTopOfMind:(profile?:string,signal?:AbortSignal)=>new Promise<TopOfMind|null>((resolve,reject)=>reads.requests.push({profile,signal,resolve,reject}))};});
import {refreshTopOfMind,fetchInspirationProcessing,fetchPrincipleStatus} from '../src/lib/api';
let world:MountedWorld|undefined;
beforeAll(()=>{installCanvasStub();setViewport(1280,900);(globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;});
beforeEach(()=>{reads.owner=VIEWER_ID;reads.requests=[];reads.datedAt=null;facts.inspirations=[{id:'source-one',text:'A synthetic source',daysAgo:0}];localStorage.clear();sessionStorage.clear();vi.mocked(refreshTopOfMind).mockClear();vi.mocked(fetchInspirationProcessing).mockReset();vi.mocked(fetchPrincipleStatus).mockReset().mockResolvedValue({phase:'ready',eligible:true,signalCount:3,topOfMindCount:1,readingPaused:false});});
afterEach(()=>{world?.unmount();world=undefined;vi.useRealTimers();});
const board=(body='Leave room for a small experiment.',profileId=reads.owner):TopOfMind=>({id:'reading-'+profileId,profileId,version:1,reason:'regenerated',createdMs:Date.now(),
  entries:[{id:'entry-one',type:'hypothesis',body,belief:null,prompt:null,locked:false,pinned:false,dismissed:false,sortOrder:0,citedSignals:[],createdMs:Date.now()}]});
const forming=()=>world!.container.querySelector('.jar-hq-inner--activities .jar-forming');
/**
 * THE SETTLED EMPTY LINE MOVED INTO THE COMPANION'S MOUTH.
 *
 * Founder, on that sentence printed across the middle of the screen with the
 * speech bubble floating through the word "formed": "I haven't formed
 * anything yet should be shown instead of the top of mind if it's not
 * existing yet."
 *
 * So it is said once, by the thing that would know, and `.jar-forming` keeps
 * only the two states the companion cannot speak to — LOADING and FAILED,
 * which are facts about a fetch rather than about what it has read. That
 * split is the whole of what these cases protect and it is now the harder
 * half: a companion that says "nothing yet" while the read is still in flight
 * is not slow, it is wrong, and it is wrong in the first person.
 */
const settled=()=>world!.container.querySelector('.jar-char-bubble-reading');
const poster=()=>world!.container.querySelector('h1.jar-poster[data-jar-chrome="1"]');
const retry=()=>[...world!.container.querySelectorAll<HTMLButtonElement>('.jar-hq-inner--activities .jar-forming button')].find(row=>row.textContent==='Try again')!;
const expectLoading=()=>{
  expect(forming()?.textContent).toContain('Loading your reading…');
  expect(forming()?.getAttribute('role')).toBe('status');
  expect(world!.container.textContent).not.toContain('I’m looking at how these connect.');
  expect(world!.container.textContent).not.toContain('Capture your first inspiration');
  expect(world!.container.querySelector('.waka-corners')).not.toBeNull();
};
it('keeps Home usable while a delayed reading loads, without claiming it is empty',async()=>{
  world=await mountWorld(facts);expectLoading();expect(reads.requests).toHaveLength(1);expect(reads.requests[0]!.profile).toBe(VIEWER_ID);
  await act(async()=>reads.requests[0]!.resolve(board()));await world.step(2);
  expect(poster()?.textContent).toContain('Leave room for a small experiment.');
  expect(world.container.textContent).not.toContain('Loading your reading…');expect(refreshTopOfMind).not.toHaveBeenCalled();
});
it('shows the real empty state only after the owned response confirms no reading',async()=>{
  /* The day one ask (2026-11-27) is answered: this is the line under it. */
  rememberImportAnswer({accountId:'owner',profileId:VIEWER_ID},'not_now');
  world=await mountWorld(facts);expectLoading();await act(async()=>reads.requests[0]!.resolve(null));
  /* THE WORDS CHANGED AND THE CLAIM DID NOT. Founder: "this should say no
     top of mind formed yet, add more inspirations. Don't say no reading."
     "Reading" is the machinery's word for the thing; "top of mind" is the
     product's, and it is the one on every other surface. What this case is
     about is unchanged — the real empty state appears only once an OWNED
     response has confirmed there is nothing, never while a read is still in
     flight. */
  /* 2026-12-28 ("아직은 할 많이 없다는게 좀 이상해"): not that it has nothing.
     2026-12-30: nor that it is connecting the only one there is. */
  expect(settled()?.textContent).toContain('I’ve got it.');
  expect(settled()?.textContent).not.toContain('looking');
  expect(settled()?.textContent).not.toMatch(/nothing|yet/i);
  /* Never answers a save with a quota (journeys audit M3, 2026-12-06:
     "I just saved. Why is it telling me to save more?"). */
  expect(settled()?.textContent).not.toMatch(/save (?:a few )?more|one more/i);
  /* AND THE POSTER NO LONGER SAYS IT TOO. The same sentence in two registers
     sixty pixels apart, with the bubble overlapping the words, is exactly
     what the founder reported. */
  expect(forming()).toBeNull();
  expect(world.container.textContent).not.toContain('Loading your reading…');expect(refreshTopOfMind).not.toHaveBeenCalled();
});
const two=[{id:'source-one',text:'A synthetic source',daysAgo:0},{id:'source-two',text:'Another synthetic source',daysAgo:1}];
const work=(phase:'processing'|'ready')=>{
  sessionStorage.setItem(profileStorageKey({accountId:'owner',profileId:VIEWER_ID},'sourceProcessing')!,JSON.stringify({profileId:VIEWER_ID,inspirationId:'source-one'}));
  vi.mocked(fetchInspirationProcessing).mockResolvedValue({profileId:VIEWER_ID,inspirationId:'source-one',receipt:null,
    currentMaterialRevision:'1',requestedMaterialRevision:'1',latestDerivedRevision:null,latestCompletedRevision:null,superseded:false,
    phase,stage:null,runAfter:null,result:phase==='ready'?{kind:'top_of_mind',topOfMindId:null,version:0,outcome:'empty'}:null,unavailableAttachments:0,canRetry:false} as never);
};
/* 2026-12-30, found by walking a first save: with one there is nothing to connect, and with two it said it was looking for days. */
it.each([
  ['one, while it is read',facts.inspirations,'processing','I’ve got it.'],
  ['two, with nothing being read',two,null,'I’ve got it.'],
  ['two, read, with nothing found',two,'ready','I’ve got it.'],
  ['two, while one is read',two,'processing','I’m looking at how these connect.'],
] as const)('with no reading yet it says only what is so: %s',async(_name,inspirations,phase,said)=>{
  rememberImportAnswer({accountId:'owner',profileId:VIEWER_ID},'not_now');
  facts.inspirations=[...inspirations];reads.datedAt=Date.now();if(phase)work(phase);
  world=await mountWorld(facts);
  for(let n=0;n<2;n+=1){await act(async()=>reads.requests.at(-1)!.resolve(null));await world.step(4);}
  expect(settled()?.textContent).toContain(said);
});
it('and asks for nothing, in both languages',()=>{
  expect(t('ko-KR','worldPersonalResting')).toBe('잘 가지고 있을게요.');
  expect(t('en-US','worldPersonalResting').replace('\n',' ')).toBe('I’ve got it. It’s safe with me.');
});
it('does not tell someone to capture their first inspiration until both reads confirm the empty state',async()=>{
  rememberImportAnswer({accountId:'owner',profileId:VIEWER_ID},'not_now');
  facts.inspirations=[];world=await mountWorld(facts);expectLoading();
  await act(async()=>reads.requests[0]!.resolve(null));
  expect(settled()?.textContent).toContain('A screenshot, something someone said: save just one?');
  expect(world.container.textContent).not.toContain('Loading your reading…');
});
it('shows a read failure, preserves a Capture draft, and coalesces explicit read-only retries',async()=>{
  world=await mountWorld(facts);
  await act(async()=>reads.requests[0]!.reject(new Error('Unavailable')));
  expect(forming()?.textContent).toContain('Couldn’t load what’s on your mind');
  expect(forming()?.getAttribute('role')).toBe('alert');
  expect(world.container.textContent).not.toContain('I’m looking at how these connect.');
  const capture=keepBox(world.container);
  const textarea=capture;
  await act(async()=>{Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(textarea,'Keep my unfinished spark');textarea.dispatchEvent(new Event('input',{bubbles:true}));});
  await act(async()=>{retry().click();retry().click();});expect(reads.requests).toHaveLength(2);
  await act(async()=>reads.requests[1]!.resolve(board()));await world.step(2);
  /* There is no "continue" step any more: the draft never left the box, so the
     only thing to prove is that it is still sitting there after the failure
     and the retries. A placeholder about resuming would be a promise about a
     drawer that no longer exists. */
  expect(keepBox(world.container).value).toBe('Keep my unfinished spark');
  expect(keepBox(world.container).value).toBe('Keep my unfinished spark');
  expect(world.container.textContent).not.toContain('Couldn’t load what’s on your mind');expect(refreshTopOfMind).not.toHaveBeenCalled();
});
it('aborts a stalled read, permits retry and refuses its late completion',async()=>{
  vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});world=await mountWorld(facts);
  await act(async()=>{vi.advanceTimersByTime(15000);});expect(reads.requests[0]!.signal?.aborted).toBe(true);expect(retry()).toBeDefined();
  await act(async()=>retry().click());expect(reads.requests).toHaveLength(2);expectLoading();
  await act(async()=>reads.requests[0]!.resolve(board('Superseded reading.')));expectLoading();
  await act(async()=>reads.requests[1]!.resolve(board('The current reading.')));await world.step(2);
  expect(poster()?.textContent).toContain('The current reading.');expect(world.container.textContent).not.toContain('Superseded reading.');
});
it('does not carry a prior profile reading across an identity change',async()=>{
  world=await mountWorld(facts);const old=reads.requests[0]!;
  reads.owner='profile-other';await world.rerender();expect(old.signal?.aborted).toBe(true);expectLoading();expect(reads.requests).toHaveLength(2);
  await act(async()=>old.resolve(board('The first profile’s private reading.',VIEWER_ID)));expectLoading();
  await act(async()=>reads.requests[1]!.resolve(board('The second profile’s reading.')));await world.step(2);
  expect(poster()?.textContent).toContain('The second profile’s reading.');expect(world.container.textContent).not.toContain('first profile');
});
it('shows loading again on a Home remount instead of flashing an empty or unvalidated reading',async()=>{
  world=await mountWorld(facts);await act(async()=>reads.requests[0]!.resolve(board()));await world.step(2);world.unmount();world=undefined;
  world=await mountWorld(facts);expect(reads.requests).toHaveLength(2);expectLoading();
  await act(async()=>reads.requests[1]!.resolve(board()));await world.step(2);expect(poster()).not.toBeNull();
});
it('silently adopts a confirmed completed reading on idle Home without buying more generation',async()=>{
  sessionStorage.setItem(profileStorageKey({accountId:'owner',profileId:VIEWER_ID},'sourceProcessing')!,JSON.stringify({profileId:VIEWER_ID,inspirationId:'source-one'}));
  vi.mocked(fetchInspirationProcessing).mockResolvedValue({profileId:VIEWER_ID,inspirationId:'source-one',receipt:null,
    currentMaterialRevision:'1',requestedMaterialRevision:'1',latestDerivedRevision:'1',latestCompletedRevision:'1',superseded:false,
    phase:'ready',stage:null,runAfter:null,result:{kind:'top_of_mind',topOfMindId:'reading-next',version:2,outcome:'changed'},unavailableAttachments:0,canRetry:false});
  world=await mountWorld(facts);
  await act(async()=>reads.requests[0]!.resolve(board()));await world.step(4);
  expect(reads.requests).toHaveLength(2);
  await act(async()=>reads.requests[1]!.resolve({...board('The completed reading arrives quietly.'),id:'reading-next',version:2}));await world.step(4);
  expect(poster()?.textContent).toContain('The completed reading arrives quietly.');
  expect(world.container.querySelector('.jar-source-status')).toBeNull();
  expect(sessionStorage.getItem(profileStorageKey({accountId:'owner',profileId:VIEWER_ID},'sourceProcessing')!)).toBeNull();
  expect(refreshTopOfMind).not.toHaveBeenCalled();
});
/* THE LINE NEVER CHANGES UNDER YOUR EYES (founder, 2026-12-26: a new top of
   mind is found by "a soft glow, once", and nothing moves unless the user
   moved it). The reading above is adopted as before; the BUBBLE keeps the
   sentence the person is looking at until home is left and come back to,
   and then lights the new one once. */
it('holds the bubble\'s line while home is being looked at, through a page opened and closed, and has the new one behind once they press on',async()=>{
  sessionStorage.setItem(profileStorageKey({accountId:'owner',profileId:VIEWER_ID},'sourceProcessing')!,JSON.stringify({profileId:VIEWER_ID,inspirationId:'source-one'}));
  vi.mocked(fetchInspirationProcessing).mockResolvedValue({profileId:VIEWER_ID,inspirationId:'source-one',receipt:null,
    currentMaterialRevision:'1',requestedMaterialRevision:'1',latestDerivedRevision:'1',latestCompletedRevision:'1',superseded:false,
    phase:'ready',stage:null,runAfter:null,result:{kind:'top_of_mind',topOfMindId:'reading-next',version:2,outcome:'changed'},unavailableAttachments:0,canRetry:false});
  world=await mountWorld(facts);
  const said=()=>world!.container.querySelector('.jar-char-bubble--reading .jar-char-bubble-reading')?.textContent;
  await act(async()=>reads.requests[0]!.resolve(board()));await world.step(4);
  expect(said()).toBe('Leave room for a small experiment.');
  const next={...board('The completed reading arrives quietly.'),id:'reading-next',version:2};
  next.entries=next.entries.map(entry=>({...entry,id:'entry-next'}));
  await act(async()=>reads.requests[1]!.resolve(next));await world.step(4);
  expect(poster()?.textContent).toContain('The completed reading arrives quietly.');
  expect(said(),'the sentence changed while it was being read').toBe('Leave room for a small experiment.');
  /* the saves page opens over home and closes again */
  await act(async()=>world!.container.querySelector<HTMLButtonElement>('.waka-home-bar-saves')!.click());await world.step(4);
  await closeOverlay(world.container);await world.step(4);
  expect(said(),'a page closed changed it').toBe('Leave room for a small experiment.');
  await act(async()=>world!.container.querySelector<HTMLButtonElement>('.jar-char-press')!.click());await world.step(4);
  expect(said()).toBe('Leave room for a small experiment.');
  await act(async()=>[...world!.container.querySelectorAll<HTMLButtonElement>('.jar-char-line-go')].at(-1)!.click());await world.step(40);
  expect(world.container.querySelector('.jar-char-bubble')?.textContent).toContain('The completed reading arrives quietly.');
});
it('retains a completed reading for later when a capture is edited during the final read',async()=>{
  sessionStorage.setItem(profileStorageKey({accountId:'owner',profileId:VIEWER_ID},'sourceProcessing')!,JSON.stringify({profileId:VIEWER_ID,inspirationId:'source-one'}));
  vi.mocked(fetchInspirationProcessing).mockResolvedValue({profileId:VIEWER_ID,inspirationId:'source-one',receipt:null,
    currentMaterialRevision:'1',requestedMaterialRevision:'1',latestDerivedRevision:'1',latestCompletedRevision:'1',superseded:false,
    phase:'ready',stage:null,runAfter:null,result:{kind:'top_of_mind',topOfMindId:'reading-next',version:2,outcome:'changed'},unavailableAttachments:0,canRetry:false});
  world=await mountWorld(facts);
  await act(async()=>reads.requests[0]!.resolve(board()));await world.step(4);
  expect(reads.requests).toHaveLength(2);
  await act(async()=>{const field=keepBox(world!.container);field.focus();Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(field,'An unfinished capture');field.dispatchEvent(new Event('input',{bubbles:true}));});
  await act(async()=>reads.requests[1]!.resolve({...board('The completed reading must wait.'),id:'reading-next',version:2}));await world.step(4);
  expect(poster()?.textContent).not.toContain('The completed reading must wait.');
  expect(keepBox(world.container).value).toBe('An unfinished capture');
  expect(sessionStorage.getItem(profileStorageKey({accountId:'owner',profileId:VIEWER_ID},'sourceProcessing')!)).not.toBeNull();
  expect(world.container.querySelector('.jar-source-status')).toBeNull();
  expect(refreshTopOfMind).not.toHaveBeenCalled();
});
it('offers an explicit re-read when stale support is hidden and automatic reading is scheduled',async()=>{
  sessionStorage.setItem(profileStorageKey({accountId:'owner',profileId:VIEWER_ID},'sourceProcessing')!,JSON.stringify({profileId:VIEWER_ID,inspirationId:'source-one'}));
  vi.mocked(fetchInspirationProcessing).mockResolvedValue({profileId:VIEWER_ID,inspirationId:'source-one',receipt:null,
    currentMaterialRevision:'1',requestedMaterialRevision:'1',latestDerivedRevision:'1',latestCompletedRevision:'0',superseded:false,
    phase:'waiting',stage:'reading',runAfter:new Date(Date.now()+86400000).toISOString(),result:null,unavailableAttachments:0,canRetry:false});
  world=await mountWorld(facts);
  await act(async()=>reads.requests[0]!.resolve({...board(),entries:[],supportChanged:true}));await world.step(2);
  expect(world.container.textContent).toContain('What this came from has changed.');
  expect(world.container.textContent).not.toContain('WAKA can start the next reading after');
  expect(world.container.querySelector('.jar-source-status')).toBeNull();
  expect(refreshTopOfMind).not.toHaveBeenCalled();
  const reread=[...world.container.querySelectorAll<HTMLButtonElement>('.jar-board-acts button')].find(row=>row.textContent?.trim()==='Write a new one');
  expect(reread).toBeDefined();
  await act(async()=>reread!.click());expect(refreshTopOfMind).toHaveBeenCalledOnce();
});
it.each(['queued','processing','waiting','failed','unknown'] as const)('keeps %s background derivation out of the user UI',async phase=>{
  sessionStorage.setItem(profileStorageKey({accountId:'owner',profileId:VIEWER_ID},'sourceProcessing')!,JSON.stringify({profileId:VIEWER_ID,inspirationId:'source-one'}));
  vi.mocked(fetchInspirationProcessing).mockResolvedValue({profileId:VIEWER_ID,inspirationId:'source-one',receipt:null,
    currentMaterialRevision:'1',requestedMaterialRevision:'1',latestDerivedRevision:'0',latestCompletedRevision:'0',superseded:false,
    phase,stage:'derivation',runAfter:new Date(Date.now()+86400000).toISOString(),result:null,unavailableAttachments:0,canRetry:false});
  world=await mountWorld(facts);await act(async()=>reads.requests[0]!.resolve({...board(),entries:[],supportChanged:true}));await world.step(2);
  expect([...world.container.querySelectorAll<HTMLButtonElement>('.jar-board-acts button')].some(row=>row.textContent?.trim()==='Write a new one')).toBe(false);
  expect(world.container.querySelector('.jar-source-status')).toBeNull();
  expect(refreshTopOfMind).not.toHaveBeenCalled();
});
/* The principles line and its Try again live in the sky, not on the board, so
   a principles failure must not hide the board's paused-reading Retry. */
it('shows the paused-reading notice with Retry on the board even when principles also failed',async()=>{
  vi.mocked(fetchPrincipleStatus).mockResolvedValue({phase:'failed',eligible:true,signalCount:3,topOfMindCount:1,readingPaused:true});
  world=await mountWorld(facts);await act(async()=>reads.requests[0]!.resolve(board()));await world.step(4);
  expect(world.container.textContent).toContain('WAKA is paused for now. Everything you saved is safe.');
  expect([...world.container.querySelectorAll<HTMLButtonElement>('.jar-board-acts button')].some(row=>row.textContent?.trim()==='Try again')).toBe(true);
});
it('a tab left open asks for the newest line when it is looked at again, and keeps what is read until they press on',async()=>{
  world=await mountWorld(facts);await act(async()=>reads.requests[0]!.resolve(board()));await world.step(2);
  const said=()=>world!.container.querySelector('.jar-char-bubble')?.textContent??'';
  expect(said()).toContain('Leave room for a small experiment.');
  const state=vi.spyOn(document,'visibilityState','get'),hidden=vi.spyOn(document,'hidden','get'),clock=vi.spyOn(Date,'now');
  const see=async(now:'hidden'|'visible')=>{state.mockReturnValue(now);hidden.mockReturnValue(now==='hidden');await act(async()=>{document.dispatchEvent(new Event('visibilitychange'));});};
  try{
    /* the same day: the mounted world has a clock of its own */const began=Date.now();clock.mockReturnValue(began);
    await see('hidden');clock.mockReturnValue(began+31_000);await see('visible');
    expect(reads.requests,'coming back did not ask for the newest reading').toHaveLength(2);
    const next=board('A line written while the tab was open.');
    await act(async()=>reads.requests[1]!.resolve({...next,id:'reading-next',version:2,entries:[{...next.entries[0]!,id:'entry-two'}]}));await world.step(2);
    expect(said()).toContain('Leave room for a small experiment.');
    await act(async()=>world!.container.querySelector<HTMLButtonElement>('.jar-char-press')!.click());await world.step(4);
    expect(world.container.querySelectorAll('.jar-char-line-go')).toHaveLength(2);
  }finally{state.mockRestore();hidden.mockRestore();clock.mockRestore();}
});
