// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): `lib/api` is the save transport;
 * `lib/data` supplies an empty owned archive; `lib/auth-context` identifies
 * the viewer. `lib/inspiration-draft-store` only pauses settlement before
 * calling the real store, exposing asynchronous storage boundaries.
 * fake-indexeddb replaces `indexedDB`; `Blob` uses cloneable Node bytes.
 * `navigator.onLine` is set to say there is no network, and `matchMedia` to say
 * there is a finger, for the one case typed on the way here. `SpeechRecognition`
 * is the browser's ear, which jsdom has none of: it writes down what it was told.
 * `helpers/canvas-stub` and
 * `helpers/render-home` replace drawing/time, not saving or draft recovery. */
import {act} from 'react';
import {Blob} from 'node:buffer';
import {IDBFactory} from 'fake-indexeddb';
import {afterEach,beforeAll,beforeEach,expect,it,vi} from 'vitest';
import {installCanvasStub,setViewport} from './helpers/canvas-stub';
import {apiMockFrom,dataMockFrom,mountWorld,VIEWER_ID,type MountedWorld} from './helpers/render-home';
import {ApiError,createInspiration,fetchInspiration,fetchInspirationSaveRequest,presignAttachment,uploadToPresignedUrl,type ApiInspiration} from '../src/lib/api';
import {loadInspirationDraft,newInspirationDraft,writeInspirationDraft} from '../src/lib/inspiration-draft-store';
import {loadDictationClips,putDictationClip} from '../src/lib/dictation-clip-store';
import {profileStorageKey} from '../src/lib/profile-storage';
import {WeekOutboxFlush} from '../src/components/WeekOutboxFlush';
import {enqueueWeekSaves,refusedSave,weekOutboxWaiting} from '../src/lib/week-outbox';
import {createRoot,type Root} from 'react-dom/client';

const facts=vi.hoisted(()=>({inspirations:[]}));
const storage=vi.hoisted(()=>({readHold:null as Promise<void>|null,hold:null as Promise<void>|null,entered:false,writeHold:null as Promise<void>|null,writeEntered:false,writeFail:false}));
vi.mock('../src/lib/data',async original=>{const made=dataMockFrom(facts);return {...await original<typeof import('../src/lib/data')>(),...made,loadInspirations:async()=>{await storage.readHold;return made.loadInspirations();}};});
vi.mock('../src/lib/api',async original=>({...await original<typeof import('../src/lib/api')>(),...apiMockFrom(facts),
  fetchInspirationSaveRequest:vi.fn(async()=>{throw new ApiError({status:404,code:'save_not_found',message:'No committed save'});}),
  createInspiration:vi.fn(),fetchInspiration:vi.fn(),presignAttachment:vi.fn(),uploadToPresignedUrl:vi.fn(),fetchPrincipleStatus:vi.fn(async()=>({phase:'ready',eligible:false,signalCount:0,topOfMindCount:0,readingPaused:false})),
}));
vi.mock('../src/lib/auth-context',async original=>{
  const session={status:'authenticated',account:{id:'capture-owner',email:'capture@example.test'},
    profile:{id:VIEWER_ID,name:'Owner',type:'human'},profiles:[],refresh:async()=>{},signOut:async()=>{}};
  return {...await original<typeof import('../src/lib/auth-context')>(),useOptionalAuth:()=>session,useAuth:()=>session};
});
vi.mock('../src/lib/inspiration-draft-store',async original=>{
  const actual=await original<typeof import('../src/lib/inspiration-draft-store')>();
  return {...actual,writeInspirationDraft:async(...args:Parameters<typeof actual.writeInspirationDraft>)=>{
    storage.writeEntered=true;await storage.writeHold;if(storage.writeFail)throw new Error("Synthetic disk failure");return actual.writeInspirationDraft(...args);
  },settleInspirationMediaDraft:async(...args:Parameters<typeof actual.settleInspirationMediaDraft>)=>{
    storage.entered=true;await storage.hold;return actual.settleInspirationMediaDraft(...args);
  }};
});
const scope={accountId:'capture-owner',profileId:VIEWER_ID};
let world:MountedWorld|undefined;
const field=()=>world!.container.querySelector<HTMLTextAreaElement>('textarea.jar-composer-text')!;
const save=()=>document.querySelector<HTMLButtonElement>('.waka-dock-save')!;
const journals=()=>Object.keys(localStorage).filter(key=>key.includes(':pendingSave:'));
async function type(text:string){await act(async()=>{Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(field(),text);field().dispatchEvent(new Event('input',{bubbles:true}));});}
beforeAll(()=>{installCanvasStub();setViewport(1280,900);(globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;});
beforeEach(()=>{
  vi.stubGlobal('indexedDB',new IDBFactory());vi.stubGlobal('Blob',Blob);localStorage.clear();sessionStorage.clear();storage.hold=null;storage.entered=false;storage.writeHold=null;storage.writeEntered=false;storage.writeFail=false;
  vi.mocked(presignAttachment).mockReset().mockImplementation(async input=>({profileId:VIEWER_ID,key:`objects/${input.filename}`,uploadUrl:'https://objects.test/upload',expiresAt:'',headers:{'Content-Type':input.contentType,'Content-Length':String(input.size)}}));
  vi.mocked(uploadToPresignedUrl).mockReset().mockResolvedValue(undefined);
  vi.mocked(fetchInspirationSaveRequest).mockReset().mockRejectedValue(new ApiError({status:404,code:'save_not_found',message:'No committed save'}));
  vi.mocked(createInspiration).mockReset().mockImplementation(async input=>({id:'saved-one',profileId:VIEWER_ID,text:input.text,
    kind:'note',source:'app',visibility:'private',category:null,experienceId:null,createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),attachments:[],reflections:[]} as ApiInspiration));
  vi.mocked(fetchInspiration).mockReset().mockResolvedValue({id:'saved-one',profileId:VIEWER_ID,text:'A deliberate capture.',kind:'note',source:'app',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),attachments:[],reflections:[]});
});
/** The app's shell sends what waits (`WeekOutboxFlush`); these tests start it when "the network" is back. */
let shell:Root|undefined;
const network=(up:boolean)=>Object.defineProperty(navigator,'onLine',{configurable:true,get:()=>up});
async function sender(){shell=createRoot(document.createElement('div'));await act(async()=>shell!.render(<WeekOutboxFlush/>));}
afterEach(()=>{network(true);act(()=>shell?.unmount());shell=undefined;world?.unmount();world=undefined;vi.unstubAllGlobals();vi.useRealTimers();});
async function open(text:string){
  world=await mountWorld(facts,{initialEntries:['/?compose=1']});
  await vi.waitFor(async()=>{await act(async()=>{});expect(field()).toBeTruthy();});
  await type(text);
  await vi.waitFor(async()=>{await act(async()=>{});expect(save()?.disabled).toBe(false);});
}

async function seedFile(uploaded=false){
  const draft={...newInspirationDraft(),revision:1,media:[{id:'source-file',type:'file' as const,name:'source.pdf',blob:new Blob(['source'],{type:'application/pdf'}),
    ...(uploaded?{uploaded:{key:'objects/source.pdf',contentType:'application/pdf',size:6}}:{})}]};
  await writeInspirationDraft(scope,draft,0);
}

it('settles a normal file save after making its upload receipt durable',async()=>{
  await seedFile();await open('A deliberate capture.');
  await act(async()=>save().click());
  await vi.waitFor(async()=>{await act(async()=>{});expect(createInspiration).toHaveBeenCalledOnce();expect(journals()).toHaveLength(0);});
  expect(vi.mocked(createInspiration).mock.calls[0]?.[0]).toMatchObject({text:'A deliberate capture.',attachments:[{type:'file',key:'objects/source.pdf',name:'source.pdf'}]});
  expect(await loadInspirationDraft(scope)).toBeNull();expect(uploadToPresignedUrl).toHaveBeenCalledOnce();
});

it('keeps newer identical words edited during upload, without retaining an already-saved object in the next draft',async()=>{
  let finish!:()=>void;vi.mocked(uploadToPresignedUrl).mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
  await seedFile();await open('A deliberate capture.');await act(async()=>save().click());
  await vi.waitFor(()=>expect(uploadToPresignedUrl).toHaveBeenCalledOnce());
  await type('A newer version.');await type('A deliberate capture.');
  await act(async()=>finish());
  await vi.waitFor(async()=>{await act(async()=>{});expect(createInspiration).toHaveBeenCalledOnce();expect(journals()).toHaveLength(0);});
  expect(field()?.value).toBe('A deliberate capture.');
  expect(await loadInspirationDraft(scope)).toMatchObject({text:'A deliberate capture.',media:[]});
});

it('removes only confirmed uploaded objects from newer words edited while the save response is pending',async()=>{
  let finish!:(value:ApiInspiration)=>void;vi.mocked(createInspiration).mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
  await seedFile(true);await open('A deliberate capture.');await act(async()=>save().click());
  await vi.waitFor(()=>expect(createInspiration).toHaveBeenCalledOnce());await type('The next inspiration.');
  await act(async()=>finish({id:'saved-one',profileId:VIEWER_ID,text:'A deliberate capture.',kind:'note',source:'app',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),attachments:[],reflections:[]}));
  await vi.waitFor(async()=>{await act(async()=>{});expect(journals()).toHaveLength(0);});
  expect(field()?.value).toBe('The next inspiration.');
  expect(await loadInspirationDraft(scope)).toMatchObject({text:'The next inspiration.',media:[]});
  expect(uploadToPresignedUrl).not.toHaveBeenCalled();
});

it('also removes consumed file receipts when newer words arrive during asynchronous cleanup',async()=>{
  let release!:()=>void;storage.hold=new Promise(resolve=>{release=resolve;});
  await seedFile(true);await open('A deliberate capture.');await act(async()=>save().click());
  await vi.waitFor(()=>expect(storage.entered).toBe(true));await type('Words written during cleanup.');
  await act(async()=>release());
  await vi.waitFor(async()=>{await act(async()=>{});expect(journals()).toHaveLength(0);});
  expect(await loadInspirationDraft(scope)).toMatchObject({text:'Words written during cleanup.',media:[]});
});

it('recovers a partial upload after remount and retries a lost save response with the same complete manifest',async()=>{
  const draft={...newInspirationDraft(),revision:1,media:['one','two'].map(id=>({id,type:'file' as const,name:`${id}.pdf`,blob:new Blob([id],{type:'application/pdf'})}))};
  await writeInspirationDraft(scope,draft,0);
  vi.mocked(uploadToPresignedUrl).mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('Offline'));
  await open('Both sources belong together.');await act(async()=>save().click());
  /* it waits on the device, whole, and the note is free (2026-12-28) */
  await vi.waitFor(async()=>{await act(async()=>{});expect(weekOutboxWaiting(scope)).toBe(1);expect(field()).toBeNull();});
  /* the network is there, so it is not blamed (2026-12-28) */
  expect(document.querySelector('.waka-home-bar-notice[data-waiting]')?.textContent).toBe('Not sent yet. It will send itself.');
  expect(document.querySelector('.jar-char-bubble')?.textContent).toContain('Not sent yet. It will send itself.');
  expect(createInspiration).not.toHaveBeenCalled();expect(await loadInspirationDraft(scope)).toBeNull();
  world!.unmount();world=undefined;
  vi.mocked(createInspiration).mockRejectedValueOnce(new ApiError({status:0,message:'Lost save response'}));
  world=await mountWorld(facts);await sender();
  await vi.waitFor(async()=>{await act(async()=>{});expect(createInspiration).toHaveBeenCalledOnce();});
  expect(weekOutboxWaiting(scope)).toBe(1);
  await act(async()=>{window.dispatchEvent(new Event('online'));});
  await vi.waitFor(async()=>{await act(async()=>{});expect(createInspiration).toHaveBeenCalledTimes(2);expect(weekOutboxWaiting(scope)).toBe(0);});
  expect(vi.mocked(presignAttachment).mock.calls.map(call=>call[0].filename)).toEqual(['one.pdf','two.pdf','two.pdf']);
  const [first,second]=vi.mocked(createInspiration).mock.calls;
  expect(first?.[0]).toMatchObject({text:'Both sources belong together.',attachments:[{key:'objects/one.pdf'},{key:'objects/two.pdf'}]});
  expect(second?.[0]).toEqual(first?.[0]);
  expect(second?.[1]).toMatchObject({profile:VIEWER_ID,requestId:first?.[1]?.requestId});
  /* asked by that id before it was sent again */
  expect(vi.mocked(fetchInspirationSaveRequest).mock.calls.at(-1)?.[0]).toBe(first?.[1]?.requestId);
  expect(await loadInspirationDraft(scope)).toBeNull();
});

it('a server in trouble is not called their internet; the words follow the network, and it goes when the server is well',async()=>{
  vi.mocked(createInspiration).mockRejectedValue(new ApiError({status:503,message:'HTTP 503'}));
  await open('A line kept through a fault.');await act(async()=>save().click());
  await vi.waitFor(async()=>{await act(async()=>{});expect(weekOutboxWaiting(scope)).toBe(1);expect(field()).toBeNull();});
  const said=()=>document.querySelector('.jar-char-bubble')?.textContent;
  expect(said()).toContain('Not sent yet. It will send itself.');
  /* the first one, still on the phone, is one they have saved (2026-12-30) */
  expect(document.body.textContent,'asked for "just one" over the one that waits').not.toContain('save just one');
  network(false);await act(async()=>{window.dispatchEvent(new Event('offline'));});
  expect(said()).toContain('Waiting for the network. It will send itself.');
  network(true);await act(async()=>{window.dispatchEvent(new Event('online'));});
  expect(said()).toContain('Not sent yet. It will send itself.');
  await sender();expect(weekOutboxWaiting(scope)).toBe(1);
  vi.mocked(createInspiration).mockImplementation(async input=>({id:'saved-late',profileId:VIEWER_ID,text:input.text,kind:'note',source:'app',visibility:'private',category:null,experienceId:null,
    createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),attachments:[],reflections:[]} as ApiInspiration));
  await act(async()=>{document.dispatchEvent(new Event('visibilitychange'));});
  await vi.waitFor(async()=>{await act(async()=>{});expect(weekOutboxWaiting(scope)).toBe(0);});
  /* gone, and the list has not brought it yet */
  expect(document.body.textContent,'asked for "just one" as the one that waited went').not.toContain('save just one');
  expect(new Set(vi.mocked(createInspiration).mock.calls.map(call=>call[1]?.requestId)).size,'one save, one id').toBe(1);
});

it('one save waiting never stops the next: three with no network, then all three, once each, in order',async()=>{
  network(false);
  const bar=()=>document.querySelector<HTMLButtonElement>('.waka-home-bar-field');
  await open('First thought.');await act(async()=>save().click());
  for(const words of ['Second thought.','Third thought.']){
    await vi.waitFor(async()=>{await act(async()=>{});expect(field()).toBeNull();expect(bar()).toBeTruthy();});
    await act(async()=>bar()!.click());
    await vi.waitFor(async()=>{await act(async()=>{});expect(field()).toBeTruthy();expect(field().value).toBe('');});
    await type(words);await vi.waitFor(async()=>{await act(async()=>{});expect(save()?.disabled).toBe(false);});
    await act(async()=>save().click());
  }
  await vi.waitFor(async()=>{await act(async()=>{});expect(weekOutboxWaiting(scope)).toBe(3);});
  expect(createInspiration).not.toHaveBeenCalled();expect(journals()).toHaveLength(0);
  network(true);
  vi.mocked(createInspiration).mockImplementation(async input=>({id:`saved-${input.text}`,profileId:VIEWER_ID,text:input.text,kind:'note',source:'app',visibility:'private',category:null,experienceId:null,
    createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),attachments:[],reflections:[]} as ApiInspiration));
  await sender();
  await vi.waitFor(async()=>{await act(async()=>{});expect(weekOutboxWaiting(scope)).toBe(0);});
  /* What just happened, at once; never "nothing to say" while the lights rise (2026-12-28). */
  expect(document.querySelector('.jar-char-bubble-reading')?.textContent).toBe('What was waiting is saved.');
  expect(vi.mocked(createInspiration).mock.calls.map(call=>call[0].text)).toEqual(['First thought.','Second thought.','Third thought.']);
  expect(document.querySelector('.waka-home-bar-notice[data-waiting]')).toBeNull();
});

/* Back online (2026-12-30) it said "Not sent yet" for the second and a half in which they were arriving,
   and never that they were in, when the wait had been longer than a line stood. */
it('back online it never says "not sent" while they are on their way, and says once that they are in, however long it waited',async()=>{
  network(false);await open('Written on the train.');await act(async()=>save().click());
  await vi.waitFor(async()=>{await act(async()=>{});expect(weekOutboxWaiting(scope)).toBe(1);expect(field()).toBeNull();});
  const line=()=>document.querySelector('.jar-char-bubble-reading')?.textContent??'',bar=()=>document.querySelector('.waka-home-bar-notice')?.textContent??'';
  expect(line()).toBe('Waiting for the network. It will send itself.');
  await act(async()=>{await new Promise(done=>setTimeout(done,4_600));});
  expect(line(),'it stopped saying that it waits').toBe('Waiting for the network. It will send itself.');
  let land!:()=>void;const held=new Promise<void>(done=>{land=done;});
  vi.mocked(createInspiration).mockImplementation(async input=>{await held;return {id:'saved-train',profileId:VIEWER_ID,text:input.text,kind:'note',source:'app',visibility:'private',category:null,experienceId:null,
    createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),attachments:[],reflections:[]} as ApiInspiration;});
  const saw:string[]=[],watch=new MutationObserver(()=>{for(const now of [line(),bar()])if(now&&saw.at(-1)!==now)saw.push(now);});
  watch.observe(document.body,{subtree:true,childList:true,characterData:true});
  await sender();network(true);await act(async()=>{window.dispatchEvent(new Event('online'));});
  await vi.waitFor(async()=>{await act(async()=>{});expect(createInspiration).toHaveBeenCalled();});
  expect(line(),'a sentence for a second or two').toBe('Waiting for the network. It will send itself.');
  await act(async()=>{await new Promise(done=>setTimeout(done,2_700));});
  expect(line()).toBe('Sending…');
  await act(async()=>land());
  await vi.waitFor(async()=>{await act(async()=>{});expect(line()).toBe('What was waiting is saved.');});watch.disconnect();
  expect(saw.join(' | ')).not.toContain('Not sent yet');
  expect(saw.filter(now=>now==='What was waiting is saved.'),saw.join(' | ')).toHaveLength(1);
},15_000);

it('a refused save says so on its own page, which can save again at once',async()=>{
  vi.mocked(createInspiration).mockRejectedValueOnce(new ApiError({status:400,message:'Too long',fieldErrors:{text:['That is too long.']}}));
  await open('A deliberate capture.');await act(async()=>save().click());
  /* REPLACES the server's own sentence, which was English under Korean (2026-12-29): WAKA's says it. */
  await vi.waitFor(async()=>{await act(async()=>{});expect(document.body.textContent).toContain('Couldn’t save this. You can edit the words.');expect(save()?.disabled).toBe(false);});
  expect(field()?.value).toBe('A deliberate capture.');expect([journals().length,weekOutboxWaiting(scope)]).toEqual([0,0]);
  await act(async()=>save().click());
  await vi.waitFor(async()=>{await act(async()=>{});expect(createInspiration).toHaveBeenCalledTimes(2);expect(journals()).toHaveLength(0);});
});

it('one refused while it waited is said by WAKA in its own bubble and opens as a note; the one behind it arrives',async()=>{
  network(false);
  await open('Refused words.');await act(async()=>save().click());
  await vi.waitFor(async()=>{await act(async()=>{});expect(weekOutboxWaiting(scope)).toBe(1);expect(field()).toBeNull();});
  vi.mocked(createInspiration).mockRejectedValueOnce(new ApiError({status:400,message:'refused'}));
  await sender();
  await vi.waitFor(async()=>{await act(async()=>{});expect(refusedSave(scope)).toBeTruthy();});
  /* 2026-12-28 ("위치가 별로야"): in the bubble, with one row under it; nothing over the bar, and no dot to another line. */
  await vi.waitFor(async()=>{await act(async()=>{});expect(document.querySelector('[data-refused] .jar-char-bubble-reading')?.textContent).toBe('One didn’t save,\nbut it’s all still here.');},{timeout:3000});
  expect(document.querySelectorAll('.jar-char-bubble')).toHaveLength(1);expect(document.querySelectorAll('.waka-under button')).toHaveLength(1);
  expect(document.querySelector('.waka-home-bar-notice, .jar-char-lines')).toBeNull();
  const open_=document.querySelector<HTMLButtonElement>('.waka-under .jar-char-bubble-act')!;
  await act(async()=>open_.click());
  await vi.waitFor(async()=>{await act(async()=>{});expect(field()?.value).toBe('Refused words.');});
  expect(refusedSave(scope)).toBeNull();expect(document.querySelector('[data-refused]')).toBeNull();
});

it.each([true,false])('a rapid double press saves once and settles the submitted draft (IndexedDB: %s)',async available=>{
  if(!available)vi.stubGlobal('indexedDB',undefined);
  await open('A deliberate capture.');
  await act(async()=>{save().click();save().click();});
  await vi.waitFor(async()=>{await act(async()=>{});expect(createInspiration).toHaveBeenCalledOnce();expect(journals()).toHaveLength(0);});
  expect(vi.mocked(createInspiration).mock.calls[0]).toMatchObject([{text:'A deliberate capture.'},{profile:VIEWER_ID,requestId:expect.any(String)}]);
  if(available)expect(await loadInspirationDraft(scope)).toBeNull();
  expect(localStorage.getItem(profileStorageKey(scope,'draft')!)).toBeNull();
});

it.each([true,false])('a phone whose storage is full still saves, once, and lets go of the words (IndexedDB: %s)',async available=>{
  if(!available)vi.stubGlobal('indexedDB',undefined);
  await open('A deliberate capture.');
  const full=vi.spyOn(Storage.prototype,'setItem').mockImplementation(()=>{throw new DOMException('full','QuotaExceededError');});
  try{
    await act(async()=>{save().click();save().click();});
    await vi.waitFor(async()=>{await act(async()=>{});expect(createInspiration).toHaveBeenCalledOnce();expect(field()?.value||'').toBe('');});
    await act(async()=>{await new Promise(done=>setTimeout(done,50));});
    expect(createInspiration).toHaveBeenCalledOnce();
  }finally{full.mockRestore();}
});

it('retains a newer draft with identical words when it is edited during save cleanup',async()=>{
  let release!:()=>void;storage.hold=new Promise(resolve=>{release=resolve;});
  await open('A deliberate capture.');
  await act(async()=>save().click());
  await vi.waitFor(()=>expect(storage.entered).toBe(true));
  await type('A newer version of that thought.');await type('A deliberate capture.');
  await vi.waitFor(async()=>expect((await loadInspirationDraft(scope))?.revision).toBeGreaterThan(2));
  await act(async()=>release());
  await vi.waitFor(async()=>{await act(async()=>{});expect(journals()).toHaveLength(0);});
  expect(field()?.value).toBe('A deliberate capture.');
  expect((await loadInspirationDraft(scope))?.text).toBe('A deliberate capture.');
  expect(createInspiration).toHaveBeenCalledOnce();
});

it('binds a text save to the draft revision at the press, not a newer revision flushed during preparation',async()=>{
  let release!:()=>void;storage.writeHold=new Promise(resolve=>{release=resolve;});
  await open('A deliberate capture.');
  await act(async()=>save().click());
  await vi.waitFor(()=>expect(storage.writeEntered).toBe(true));
  expect(createInspiration).not.toHaveBeenCalled();
  await type('A newer version of that thought.');await type('A deliberate capture.');
  await act(async()=>release());
  await vi.waitFor(async()=>{await act(async()=>{});expect(createInspiration).toHaveBeenCalledOnce();expect(journals()).toHaveLength(0);});
  expect(field()?.value).toBe('A deliberate capture.');
  expect((await loadInspirationDraft(scope))?.text).toBe('A deliberate capture.');
});

it('preserves a newer identical text draft when IndexedDB is unavailable',async()=>{
  vi.stubGlobal('indexedDB',undefined);
  let finish!:(value:ApiInspiration)=>void;
  vi.mocked(createInspiration).mockImplementationOnce(()=>new Promise(resolve=>{finish=resolve;}));
  await open('A deliberate capture.');await act(async()=>save().click());
  await vi.waitFor(()=>expect(createInspiration).toHaveBeenCalledOnce());
  await type('A newer version of that thought.');await type('A deliberate capture.');
  await act(async()=>finish({id:'saved-one',profileId:VIEWER_ID,text:'A deliberate capture.',kind:'note',source:'app',
    createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),attachments:[],reflections:[]}));
  await vi.waitFor(async()=>{await act(async()=>{});expect(journals()).toHaveLength(0);});
  expect(field()?.value).toBe('A deliberate capture.');
  expect(createInspiration).toHaveBeenCalledOnce();
});

it('does not clear a newer identical draft when an older pending save was deleted on the server',async()=>{
  let lose!:()=>void;vi.mocked(createInspiration).mockImplementationOnce(()=>new Promise((_,reject)=>{lose=()=>reject(new Error('Lost response'));}));
  await open('A deliberate capture.');await act(async()=>save().click());
  await vi.waitFor(()=>expect(createInspiration).toHaveBeenCalledOnce());
  const intent=JSON.parse(localStorage.getItem(journals()[0]!)!);
  expect(intent.input.text).toBe('A deliberate capture.');
  expect(intent.draft).toMatchObject({id:expect.any(String),revision:expect.any(Number)});
  await type('A newer version of that thought.');await type('A deliberate capture.');
  await vi.waitFor(async()=>expect((await loadInspirationDraft(scope))?.revision).toBeGreaterThan(intent.draft.revision));
  vi.mocked(fetchInspirationSaveRequest).mockRejectedValue(new ApiError({status:410,code:'saved_item_removed',message:'Removed'}));
  await act(async()=>lose());
  /* the older save goes on in the line under its own id; the newer words stay on the page */
  await vi.waitFor(async()=>{await act(async()=>{});expect(journals()).toHaveLength(0);expect(weekOutboxWaiting(scope)).toBe(1);});
  await sender();
  await vi.waitFor(async()=>{await act(async()=>{});expect(weekOutboxWaiting(scope)).toBe(0);});
  expect(vi.mocked(fetchInspirationSaveRequest).mock.calls.at(-1)?.[0]).toBe(intent.requestId);
  expect(field()?.value).toBe('A deliberate capture.');
  expect((await loadInspirationDraft(scope))?.text).toBe('A deliberate capture.');
  expect(createInspiration).toHaveBeenCalledOnce();
});

it('times out slow cleanup without letting its late completion replace a newer draft after retry',async()=>{
  let release!:()=>void;storage.hold=new Promise(resolve=>{release=resolve;});
  await open('A deliberate capture.');vi.useFakeTimers({toFake:['setTimeout','clearTimeout']});
  await act(async()=>save().click());
  await vi.waitFor(()=>expect(storage.entered).toBe(true));
  await act(async()=>vi.advanceTimersByTimeAsync(15_000));
  expect(journals()).toHaveLength(1);
  await type('A newer thought must survive.');storage.hold=null;
  await act(async()=>[...document.querySelectorAll<HTMLButtonElement>('button')].find(button=>button.textContent==='Try again')!.click());
  await vi.waitFor(async()=>{await act(async()=>{});expect(journals()).toHaveLength(0);});
  await act(async()=>{release();await loadInspirationDraft(scope);});
  expect(field()?.value).toBe('A newer thought must survive.');
  expect((await loadInspirationDraft(scope))?.text).toBe('A newer thought must survive.');
  expect(createInspiration).toHaveBeenCalledOnce();
});

it('signed out as Save was pressed, coming back does not open an empty page over the words that wait (2026-12-29)',async()=>{
  network(false);
  await enqueueWeekSaves(scope,[{text:'Written as the session ended.',media:[]}],null);
  world=await mountWorld(facts,{initialEntries:['/?compose=1']});
  await act(async()=>{await new Promise(done=>setTimeout(done,400));});
  expect(field()).toBeNull();
  expect(weekOutboxWaiting(scope)).toBe(1);
});
it('but words still being written stay open, whatever waits behind them',async()=>{
  network(false);
  await enqueueWeekSaves(scope,[{text:'An earlier one.',media:[]}],null);
  await writeInspirationDraft(scope,{...newInspirationDraft(),revision:1,text:'Half a thought'},0);
  world=await mountWorld(facts,{initialEntries:['/?compose=1']});
  await vi.waitFor(async()=>{await act(async()=>{});expect(field()?.value).toBe('Half a thought');});
  await act(async()=>{await new Promise(done=>setTimeout(done,50));});
  expect(field()?.value).toBe('Half a thought');
});

it('the page going away while a save is handed to the line does not leave the same words on the page to be saved again (2026-12-29)',async()=>{
  let release!:()=>void;storage.hold=new Promise(resolve=>{release=resolve;});
  vi.mocked(createInspiration).mockRejectedValue(new ApiError({status:401,message:'Unauthorized'}));
  await open('Written as the session ended.');await act(async()=>save().click());
  await vi.waitFor(async()=>{await act(async()=>{});expect(weekOutboxWaiting(scope)).toBe(1);expect(storage.entered).toBe(true);});
  world!.unmount();world=undefined;release();
  await vi.waitFor(async()=>{expect(await loadInspirationDraft(scope)).toBeNull();expect(localStorage.getItem(profileStorageKey(scope,'draft')!)).toBeNull();});
  world=await mountWorld(facts,{initialEntries:['/?compose=1']});
  await act(async()=>{await new Promise(done=>setTimeout(done,400));});
  expect(field()).toBeNull();expect(weekOutboxWaiting(scope)).toBe(1);
});

/* TYPED WHILE HOME WAS STILL COMING, OVER A DRAFT ALREADY THERE (2026-12-29): the letters were thrown away. */
it('letters typed on the way from the cohort go on a line after the draft that was there',async()=>{
  vi.stubGlobal('matchMedia',(query:string)=>({matches:query.includes('coarse'),media:query,addEventListener(){},removeEventListener(){},addListener(){},removeListener(){}}));
  await writeInspirationDraft(scope,{...newInspirationDraft('What was there.'),revision:1},0);
  const {handToHome}=await import('../src/lib/bar-handoff');handToHome({kind:'write'});
  (document.activeElement as HTMLInputElement).value='typed on the way';
  world=await mountWorld(facts);
  await vi.waitFor(async()=>{await act(async()=>{});expect(field()?.value).toBe('What was there.\ntyped on the way');});
});

it('keeps a group writing handoff separate from earlier private words and a waiting recording',async()=>{
  vi.stubGlobal('matchMedia',(query:string)=>({matches:query.includes('coarse'),media:query,addEventListener(){},removeEventListener(){},addListener(){},removeListener(){}}));
  const prior={...newInspirationDraft('Private unfinished thought.'),revision:1};
  await writeInspirationDraft(scope,prior,0);
  await putDictationClip(scope,{id:'old-spoken',surface:`notepad:${prior.id}`,blob:new Blob(['private audio'],{type:'audio/webm'}),mimeType:'audio/webm',createdAt:Date.now()});
  const {handToHome}=await import('../src/lib/bar-handoff');handToHome({kind:'write',groupId:'g-1'});
  (document.activeElement as HTMLInputElement).value='typed for this group';
  world=await mountWorld(facts);
  await vi.waitFor(async()=>{await act(async()=>{});expect(field()?.value).toBe('typed for this group');});
  expect(world.container.querySelector('.waka-dictation-recovery')).toBeNull();
  expect((await loadInspirationDraft(scope,prior.id))?.text).toBe('Private unfinished thought.');
  expect((await loadDictationClips(scope)).map(c=>c.surface)).toEqual([`notepad:${prior.id}`]);
  await vi.waitFor(async()=>{await act(async()=>{});expect(save()?.disabled).toBe(false);});
  await act(async()=>save().click());
  await vi.waitFor(async()=>{await act(async()=>{});expect(createInspiration).toHaveBeenCalledOnce();});
  expect(vi.mocked(createInspiration).mock.calls[0]![0].text).toBe('typed for this group');
});

it('refuses a fresh photo when the previous draft could not be durably set aside, without mixing its recording',async()=>{
  const prior={...newInspirationDraft('Earlier draft'),revision:1};
  await writeInspirationDraft(scope,prior,0);
  await putDictationClip(scope,{id:'old-spoken',surface:`notepad:${prior.id}`,blob:new Blob(['audio'],{type:'audio/webm'}),mimeType:'audio/webm',createdAt:Date.now()});
  world=await mountWorld(facts,{initialEntries:['/?compose=1']});
  await vi.waitFor(async()=>{await act(async()=>{});expect(field()?.value).toBe('Earlier draft');});
  storage.writeFail=true; storage.writeEntered=false;
  await type('Earlier draft with unsaved words');
  await vi.waitFor(async()=>{await act(async()=>{});expect(storage.writeEntered).toBe(true);});
  await act(async()=>{await new Promise(r=>setTimeout(r,30));field().dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));});
  await vi.waitFor(async()=>{await act(async()=>{});expect(field()).toBeNull();});
  const input=world.container.querySelector<HTMLInputElement>('input[data-capture-door="photos"]')!;
  const photo=new File([new Uint8Array([137,80,78,71])],'new.png',{type:'image/png'});
  await act(async()=>{Object.defineProperty(input,'files',{value:[photo],configurable:true});input.dispatchEvent(new Event('change',{bubbles:true}));});
  await act(async()=>{await new Promise(r=>setTimeout(r,60));});
  expect(field()).toBeNull();
  expect(world.container.textContent).toContain('Finish the previous draft first');
  expect(createInspiration).not.toHaveBeenCalled();
  expect((await loadDictationClips(scope)).map(c=>c.surface)).toEqual([`notepad:${prior.id}`]);
  expect((await loadInspirationDraft(scope,prior.id))?.media).toEqual([]);
});

it('blocks a note commit if the recording lookup failed while its draft database is available',async()=>{
  const original=indexedDB.open.bind(indexedDB);
  const openDb=vi.spyOn(indexedDB,'open').mockImplementation((name,version)=>{
    if(name==='waka-dictation-clips')throw new Error('Synthetic clip store failure');
    return original(name,version);
  });
  try {
    world=await mountWorld(facts,{initialEntries:['/?compose=1']});
    await vi.waitFor(async()=>{await act(async()=>{});expect(field()).toBeTruthy();});
    await type('A typed beginning');
    await vi.waitFor(async()=>{await act(async()=>{});expect(world.container.textContent).toContain('Couldn’t load recordings. Reload to try again.');});
    expect(save()?.disabled).toBe(true);
    await act(async()=>{field().dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',ctrlKey:true,bubbles:true}));});
    expect(createInspiration).not.toHaveBeenCalled();
  } finally { openDb.mockRestore(); }
});

/* THE VOICE PRESSED IN A TALK (January 10 walked, 2026-12-30): home's arrival shut the note the press had opened,
   which stopped the microphone it had started, and an empty note stood there instead. */
it('a voice pressed on a talk’s page is still listening once home has arrived',async()=>{
  const told:string[]=[];
  class Ear{start(){told.push('start');}stop(){told.push('stop');}abort(){}}
  vi.stubGlobal('SpeechRecognition',Ear);
  const {handToHome}=await import('../src/lib/bar-handoff');handToHome({kind:'say'});
  /* A slow hall: the draft on the phone is ready first, then home. */
  storage.readHold=new Promise(done=>setTimeout(done,150));
  world=await mountWorld(facts);
  await vi.waitFor(async()=>{await act(async()=>{});expect(told).toContain('start');});
  storage.readHold=null;
  await act(async()=>{await new Promise(done=>setTimeout(done,600));});
  expect(told).toEqual(['start']);
  expect(document.querySelector('.waka-listening-done')).not.toBeNull();
});

it('what is said from a talk’s page is saved with the talk it was said on, and the next note is not',async()=>{
  class Ear{onresult?:(event:unknown)=>void;onend?:()=>void;start(){setTimeout(()=>{const said=Object.assign([{transcript:'첫차 타는 사람들 얘기'}],{isFinal:true});this.onresult?.({resultIndex:0,results:[said]});},20);}stop(){setTimeout(()=>this.onend?.(),5);}abort(){this.stop();}}
  vi.stubGlobal('SpeechRecognition',Ear);
  const {handToHome}=await import('../src/lib/bar-handoff');handToHome({kind:'say',groupId:'g-1',momentId:'m-1'});
  storage.readHold=new Promise(done=>setTimeout(done,150));
  world=await mountWorld(facts);
  await vi.waitFor(async()=>{await act(async()=>{});expect(document.querySelector('.waka-listening-done')).not.toBeNull();});
  storage.readHold=null;await act(async()=>{await new Promise(done=>setTimeout(done,600));});
  await act(async()=>document.querySelector<HTMLButtonElement>('.waka-listening-done')!.click());
  await vi.waitFor(async()=>{await act(async()=>{});expect(createInspiration).toHaveBeenCalledOnce();});
  expect(vi.mocked(createInspiration).mock.calls[0]![0]).toMatchObject({text:'첫차 타는 사람들 얘기',fromMoment:'m-1'});
});

/* NOBODY SIGNS IN AS AN AGENT (2026-12-29): what waited for one was never sent. */
it('an edit of an agent’s inspiration that was deleted elsewhere goes into that agent’s memory as a new one',async()=>{
  const agent={accountId:scope.accountId,profileId:'an-agent'},drafts=await import('../src/lib/note-edit-drafts');
  drafts.writeNoteEdit(agent,'gone','Before.','Written for the agent.',null);
  expect(await drafts.saveEditAsNew(agent,'gone')).toBe(true);expect([weekOutboxWaiting(scope),weekOutboxWaiting(agent)]).toEqual([0,1]);
  await enqueueWeekSaves({accountId:'someone-else',profileId:'theirs'},[{text:'Not ours.',media:[]}],null);
  await sender();
  await vi.waitFor(async()=>{await act(async()=>{});expect(weekOutboxWaiting(agent)).toBe(0);});
  expect(createInspiration).toHaveBeenCalledOnce();
  expect(vi.mocked(createInspiration).mock.calls[0]).toMatchObject([{text:'Written for the agent.'},{profile:'an-agent'}]);
});
