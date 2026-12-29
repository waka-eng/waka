// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): `lib/data` supplies the memory layers;
 * `lib/api` supplies review queues; `lib/api/inspiration-relevance` supplies
 * decisions/reloads; `lib/api/principles` the person's principles; `lib/api/conversations` supplies the chat list a new
 * chat reads and owned opening projection (actual source proofs run in API tests); `lib/auth-context` supplies the viewer. They are server
 * boundaries whose reads and writes these controls must prove.
 * `helpers/render-home` and `helpers/canvas-stub` replace drawing and timing,
 * never Home's behavior. */
import { act } from 'react';
import {prepareConversationOpening} from '../src/lib/api/conversations';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { apiMockFrom, dataMockFrom, mountWorld, diveIntoReview, pressHomeBar, closeOverlay, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { listClaims, listHarvest, listInspirationReviews } from '../src/lib/api';
import { readInspirationRelevance, reviewInspiration, type InspirationRelevance } from '../src/lib/api/inspiration-relevance';
import { ApiError } from '../src/lib/api/http';
import { fetchPrincipleRead } from '../src/lib/api/principles';

vi.mock('../src/lib/api',async original=>({...await original<typeof import('../src/lib/api')>(),...apiMockFrom({inspirations:[]}),
  listClaims:vi.fn(),listHarvest:vi.fn(),listInspirationReviews:vi.fn()}));
vi.mock('../src/lib/api/principles',async original=>({...await original<typeof import('../src/lib/api/principles')>(),fetchPrincipleRead:vi.fn(async()=>({principles:[],status:{phase:'ready',eligible:false}}))}));
vi.mock('../src/lib/api/inspiration-relevance',async original=>({...await original<typeof import('../src/lib/api/inspiration-relevance')>(),reviewInspiration:vi.fn(),readInspirationRelevance:vi.fn()}));
/* A new chat reads the chat list once (whether generation is on): answered
   here, so "Chat about this" opens a chat that can be reached. */
vi.mock('../src/lib/api/conversations',async original=>({...await original<typeof import('../src/lib/api/conversations')>(),prepareConversationOpening:vi.fn(),listConversations:vi.fn(async(profile:string)=>({profileId:profile,conversations:[],generationEnabled:true}))}));
vi.mock('../src/lib/data',async original=>({...await original<typeof import('../src/lib/data')>(),...dataMockFrom({inspirations:[]})}));
vi.mock('../src/lib/auth-context',async original=>({...await original<typeof import('../src/lib/auth-context')>(),useOptionalAuth:()=>({status:'authenticated',account:{id:'account',email:'owner@example.test'},profile:{id:VIEWER_ID,name:'Owner',type:'human'},profiles:[]})}));
const original:InspirationRelevance={id:'66666666-6666-4666-8666-666666666666',text:'Build a business I can run alone.',kind:'note',createdAt:'2026-08-01T12:00:00Z',sourceRevision:'3',reviewVersion:0,memoryExcludedAt:null,reviewAfter:null,attachmentLabel:null,photoId:null,labelType:null};
let world:MountedWorld;
beforeAll(()=>{installCanvasStub();setViewport(390,844);(globalThis as {IS_REACT_ACT_ENVIRONMENT?:boolean}).IS_REACT_ACT_ENVIRONMENT=true;});
beforeEach(()=>{
  localStorage.clear(); // "Later" holds for the day on this device (`put-off`)
  vi.mocked(fetchPrincipleRead).mockResolvedValue({principles:[],status:{phase:'ready',eligible:false}} as never);
  vi.mocked(prepareConversationOpening).mockResolvedValue({available:true,provenance:'application',quote:original.text,ask:'Does this still matter to you?',sources:[],binding:{version:1,locale:'en-US',kind:'source',source:{kind:'inspiration',id:original.id,hash:'synthetic-current-proof'},why:false,supports:[],question:'worldInspirationReviewQuestion',hash:'1'.repeat(64)}});
  vi.mocked(listHarvest).mockResolvedValue([]);vi.mocked(listClaims).mockResolvedValue({claims:[],more:false});
  vi.mocked(listInspirationReviews).mockResolvedValue([original]);vi.mocked(reviewInspiration).mockResolvedValue();
});
afterEach(()=>{world?.unmount();vi.clearAllMocks();});
const button=(text:string)=>[...world.container.querySelectorAll<HTMLButtonElement>('button')].find(b=>b.textContent?.trim()===text)!;
const settle=async()=>{await act(async()=>{await new Promise(r=>setTimeout(r,330));});await world.step(5);};
async function open(){world=await mountWorld();await diveIntoReview(world.container,world.step);}
/* NO MENU ROW FOR REVIEW (2026-11-08): a tap on the creature offers it, and
   the glasses go on only while it asks (2026-11-09). */
const sim=()=>(window as unknown as {wakaSim:()=>{think(on:boolean):void}}).wakaSim();
const tapCreature=async()=>{await act(async()=>world.container.querySelector<HTMLButtonElement>('.jar-char-press')!.click());};
it('asks through the creature, glasses on only while it asks, even without signals or collector suggestions',async()=>{
  world=await mountWorld();
  expect(world.container.querySelector('.waka-home-actions'),'the Actions menu is still on home').toBeNull();
  /* AT REST THE CREATURE IS PLAIN, even with something waiting: founder,
     "this glass mode is only when agent asks u if certain things are still
     true". */
  const think=vi.spyOn(sim(),'think');
  await pressHomeBar(world.container,'Save an inspiration');await settle();
  await closeOverlay(world.container);await settle();
  expect(think.mock.calls.some(([on])=>on),'the glasses went on at rest').toBe(false);
  /* The reading still comes first; a tap is the ask. */
  expect(world.container.querySelector('.jar-pick')).toBeNull();
  /* 2026-12-28: and the ask is the question itself, with no "I have a question" first. */
  await tapCreature();await world.step(2);
  expect(world.container.textContent).toContain('Does this still matter to you?');expect(world.container.textContent).toContain(original.text);
  expect(think,'the glasses are not on while it asks').toHaveBeenLastCalledWith(true);
  /* 2026-12-27: the card has no source line at all; the date is the
     reader's title (it was the date alone since 2026-11-12: "strip all
     unnecessary descriptive text across the experience"). */
  expect(world.container.querySelector('.jar-pick-slip .jar-pick-source')).toBeNull();
  expect(world.container.querySelector('.jar-pick-slip')?.textContent).not.toContain('Your inspiration');
  expect(world.container.textContent).not.toContain('Tap to read all');
  await act(async()=>button('Yes').click());await settle();
  expect(reviewInspiration).toHaveBeenCalledWith(original,VIEWER_ID,'relevant',expect.any(String));
  expect(world.container.querySelector('.jar-pick-slip')).toBeNull();
  /* It asked, so it answers the answer (founder, 2026-11-19). */
  expect(world.container.querySelector('.jar-char-bubble')?.textContent,'the creature said nothing back to a yes').toContain('I’ll keep it close.');
  expect(world.container.querySelector('.jar-char-bubble .jar-char-bubble-acts'),'a reply offered a chat about itself').toBeNull();
});
/* TOP OF MIND IS THE MAIN BUBBLE: a tapped bubble goes back to it after a few seconds. */
/* 2026-12-28: a question does not leave while it is being thought about, so a
   principle is the line that goes back by itself here. */
it('returns to top of mind a few seconds after a tap changed the bubble, and never takes a question away',async()=>{
  vi.mocked(fetchPrincipleRead).mockResolvedValue({principles:[{id:'11111111-1111-4111-8111-111111111111',statement:'Mornings are for making.',status:'accepted',source:'authored',citedSignals:[],evidence:[]}],status:{phase:'ready',eligible:true}} as never);
  world=await mountWorld();await settle();
  const bubble=()=>world.container.querySelector('.jar-char-bubble')?.textContent??'',first=bubble();
  const wait=async()=>{await act(async()=>{await new Promise(r=>setTimeout(r,6300));});await world.step(5);};
  await tapCreature();
  expect(world.container.querySelector('.jar-pick'),'the tap did not offer review').not.toBeNull();
  await wait();
  expect(world.container.querySelector('.jar-pick'),'the question left by itself').not.toBeNull();
  await tapCreature();await settle();
  expect(bubble()).toContain('Mornings are for making.');
  await wait();
  expect(bubble(),'it did not go back to the first line').toBe(first);
},25000);
it('shows nothing about review, and no glasses, when nothing waits',async()=>{
  vi.mocked(listInspirationReviews).mockResolvedValue([]);
  world=await mountWorld();
  await pressHomeBar(world.container,'Save an inspiration');await settle();
  await closeOverlay(world.container);await settle();
  /* THE GLASSES HERE ARE THE FIRST ASK'S, NOT REVIEW'S (2026-12-27). This
     world has nothing saved. Until today the bring-in ask stood in front of
     the ask for a first save, so no glasses were on and this line read "no
     glasses at all". With nothing saved the first ask now stands at once,
     glasses on (founder, 2026-12-15; `empty-home-asks.test.tsx`). What this
     test holds is unchanged: review is never offered when nothing waits,
     and the glasses it sees are worn only while that ask stands. */
  expect(world.container.querySelector('.jar-char-bubble[data-invites="save"]'),'glasses on, and it is not the ask for a first save').not.toBeNull();
  for(let tap=0;tap<4;tap+=1){
    await tapCreature();
    expect(world.container.querySelector('.jar-pick'),'the creature offered review with nothing waiting').toBeNull();
  }
  expect(world.container.textContent).not.toContain('Nothing to review right now.');
});
it('keeps the same original on a failed write and retries with the same request identity',async()=>{
  vi.mocked(reviewInspiration).mockRejectedValueOnce(new Error('offline'));
  await open();await act(async()=>button('Not really').click());await settle();
  expect(world.container.textContent).toContain(original.text);
  const first=vi.mocked(reviewInspiration).mock.calls[0];
  await act(async()=>button('Not really').click());await settle();
  expect(vi.mocked(reviewInspiration).mock.calls[1]).toEqual(first);
  expect(first[2]).toBe('not_relevant');expect(world.container.querySelector('.jar-pick-slip')).toBeNull();
});
/* NO "NOT NOW"; OPEN READS IT WHOLE WITHOUT LEAVING (founder, 2026-11-12).
   REPLACED 2026-12-27 (founder: "i also think this design can be prettier";
   "every single text and design component must earn its place"): the round
   Chat about this between the two answers. The bubble's foot holds the
   answers (Yes, Not really, Later); Chat about this is a quiet word in the
   reader's foot, where the whole save is. Open lays
   the whole inspiration over the review, "<" puts it away onto the same
   card, and Yes from there answers and moves on. */
it('reads the whole inspiration over the review and answers from there, with no Not now',async()=>{
  await open();
  expect(button('Not now'),'Not now came back').toBeUndefined();
  expect(world.container.querySelector('button[aria-label="Chat about this"]'),'the round chat is back between the answers').toBeNull();
  expect([...world.container.querySelectorAll('.jar-pick .jar-char-bubble-acts button')].map(b=>b.textContent?.trim())).toEqual(['Yes','Not really','Later']);
  /* A tap on the card reads it all (founder's swipe card, 2026-11-12). */
  const tapCard=()=>act(async()=>{world.container.querySelector<HTMLElement>('.jar-pick-slip')!.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));});
  await tapCard();
  const reader=()=>document.querySelector<HTMLElement>('.waka-review-reader');
  expect(reader()?.textContent).toContain(original.text);
  expect([...reader()!.querySelectorAll('.waka-review-reader-foot button')].map(b=>b.textContent?.trim())).toEqual(['Yes','Not really']);
  await act(async()=>reader()!.querySelector<HTMLButtonElement>('.waka-surface-back')!.click());
  expect(reader(),'"<" did not put the reader away').toBeNull();
  expect(world.container.querySelector('.jar-pick-slip'),'"<" left the review').not.toBeNull();
  await tapCard();
  await act(async()=>[...reader()!.querySelectorAll<HTMLButtonElement>('button')].find(b=>b.textContent?.trim()==='Yes')!.click());await settle();
  expect(reviewInspiration).toHaveBeenCalledWith(original,VIEWER_ID,'relevant',expect.any(String));
  expect(reader()).toBeNull();
});
it('requires reading changed wording before an explicit new choice',async()=>{
  vi.mocked(reviewInspiration).mockRejectedValueOnce(new ApiError({status:409,message:'changed'}));
  const fresh={...original,text:'Work with a small team.',sourceRevision:'4'};vi.mocked(readInspirationRelevance).mockResolvedValue(fresh);
  await open();await act(async()=>button('Yes').click());await settle();
  expect(world.container.textContent).toContain('This inspiration changed.');
  await act(async()=>button('Open the new version').click());expect(world.container.textContent).toContain(fresh.text);
  expect(reviewInspiration).toHaveBeenCalledOnce();
  await act(async()=>button('Yes').click());await settle();
  expect(vi.mocked(reviewInspiration).mock.calls[1][0]).toEqual(fresh);
});
it('limits a mixed sitting to five and reserves two slots for originals',async()=>{
  vi.mocked(listInspirationReviews).mockResolvedValue([original,{...original,id:'original-2'}]);
  vi.mocked(listClaims).mockResolvedValue({claims:Array.from({length:5},(_,i)=>({id:`signal-${i}`,statement:`Signal ${i}`,status:'active',confidence:80,evidenceCount:3,lastEvidenceAt:null,locked:false,unsupported:false,sharedGroupIds:[],createdAt:'2026-08-01T00:00:00Z'})),more:false});
  await open();expect(world.container.textContent).toContain(original.text);
  await act(async()=>button('Yes').click());await settle();
  /* 2026-12-27: the creature's reply to that yes opens the next question,
     in the same bubble, and nothing else is said over the card. */
  expect(world.container.querySelector('.jar-pick [data-reply]')?.textContent,'the reply to a yes was dropped mid-sitting').toBe('Good. I’ll keep it close.');
  expect(world.container.querySelectorAll('.jar-char-bubble'),'the reply is a second bubble over the card').toHaveLength(1);
  await act(async()=>button('Yes').click());await settle();
  expect(world.container.textContent).toContain('Signal 0');
  expect(world.container.querySelector('.jar-pick [data-reply]')?.textContent).toBe('Good. I’ll keep it close.');
  expect(world.container.textContent).not.toContain('Signal 3');
});
it('shows nothing when the queue cannot load, and asks again on the next tap',async()=>{
  vi.mocked(listInspirationReviews).mockRejectedValueOnce(new Error('offline'));
  world=await mountWorld();await settle();
  expect(world.container.textContent).not.toContain('Couldn’t load reviews');
  expect(world.container.textContent).not.toContain('Nothing to review right now.');
  const asked=vi.mocked(listInspirationReviews).mock.calls.length;
  await tapCreature();await settle();
  expect(vi.mocked(listInspirationReviews).mock.calls.length,'the tap did not ask for the queue again').toBeGreaterThan(asked);
  /* Around the cycle once more, and the queue that came back is asked about. */
  for(let tap=0;tap<4&&!world.container.querySelector('.jar-pick');tap+=1)await tapCreature();
  expect(world.container.querySelector('.jar-pick')?.textContent,'the queue that came back was not asked about').toContain('Does this still matter to you?');
});
it('removes signals that lost their support after an original is marked irrelevant',async()=>{
  const signal={id:'retired-signal',statement:'A conclusion from this original.',status:'active' as const,confidence:80,evidenceCount:3,lastEvidenceAt:null,locked:false,unsupported:false,sharedGroupIds:[],createdAt:'2026-08-01T00:00:00Z'};
  vi.mocked(listClaims).mockResolvedValueOnce({claims:[signal],more:false}).mockResolvedValue({claims:[],more:false});
  await open();await act(async()=>button('Not really').click());await settle();
  expect(listClaims).toHaveBeenCalledTimes(2);
  expect(world.container.textContent).not.toContain(signal.statement);
  expect(world.container.querySelector('.jar-pick-slip')).toBeNull();
  expect(world.container.querySelector('.jar-char-bubble')?.textContent,'the creature said nothing back to a no').toContain('I’ll let it rest.');
});
it('shows no stale signal cards when relevance revalidation fails, and asks again on the next tap',async()=>{
  vi.mocked(listClaims).mockResolvedValueOnce({claims:[],more:false}).mockRejectedValueOnce(new Error('offline'));
  await open();await act(async()=>button('Not really').click());await settle();
  expect(world.container.querySelector('.jar-pick-slip'),'a stale signal card stayed up').toBeNull();
  expect(reviewInspiration).toHaveBeenCalledOnce();
  /* Nothing is shown for the failure; the next tap on the creature asks again. */
  const asked=vi.mocked(listClaims).mock.calls.length;
  await tapCreature();await settle();
  expect(vi.mocked(listClaims).mock.calls.length,'the tap did not ask for the queue again').toBeGreaterThan(asked);
});

/* CHAT ABOUT THIS: the chat opens on the creature asking the card's own
   question, the inspiration quoted under it (founder, 2026-11-12). */
/* The chat on this question (2026-11-12) is gone, founder, 2026-12-28: a chat act
   stands only under a thought WAKA has said; this is a question with its answers. */
it('shows a picture save as its picture, not its file name (founder, 2026-11-27)',async()=>{
  vi.mocked(listInspirationReviews).mockResolvedValue([{...original,text:'',attachmentLabel:'IMG_1431.png',photoId:'77777777-7777-4777-8777-777777777777',labelType:'image'}]);
  await open();
  /* 2026-12-28: what is asked about is over the question, in no card (`OwnSave`). */
  expect(world.container.querySelector('.jar-pick .waka-pair-own .waka-saved-photo'),'the picture is on the card').not.toBeNull();
  /* Seen nowhere, but spoken, and still the chat's quote the server binds. */
  /* 2026-12-29: and by its day, since "A photo" does not say which. */
  expect(world.container.querySelector('.jar-pick .waka-pair-own .sr-only')?.textContent).toMatch(/^Photo from [A-Z][a-z]{2} \d{1,2}$/);
  const visible=world.container.querySelector('.jar-pick')?.textContent??'';
  expect(visible).not.toContain('IMG_1431.png');
});
it('keeps a link title beside a picture even with no words (code review, 2026-11-27)',async()=>{
  vi.mocked(listInspirationReviews).mockResolvedValue([{...original,text:'',attachmentLabel:'A link',photoId:'77777777-7777-4777-8777-777777777777',labelType:'link'}]);
  await open();
  expect(world.container.querySelector('.jar-pick .waka-pair-own')?.textContent).toContain('A link');
});
it('never shows a file name beside a picture (code review, 2026-11-27)',async()=>{
  vi.mocked(listInspirationReviews).mockResolvedValue([{...original,text:'',attachmentLabel:'scan_0042.pdf',photoId:'77777777-7777-4777-8777-777777777777',labelType:'file'}]);
  await open();
  expect(world.container.textContent).not.toContain('scan_0042.pdf');
});

/* ═══ THE SITTING'S WAY OUT IS "LATER", OR THE CREATURE (founder, 2026-11-29,
   over the corner's X) ═══ The question is the creature's, in its bubble.
   REPLACED 2026-12-27 (founder: "why not centered", "i also think this
   design can be prettier"): the save on a dark slip hung under a risen
   creature, with a picture given the room. What it asks about is said in the
   bubble over the question, in quieter ink and no card (2026-12-28); a press
   reads it whole. Later
   leaves without an answer, so the card stays due, on another day (2026-12-29,
   `put-off`); the creature takes its glasses off. */
it('asks in the creature\'s bubble, and leaves by Later or the creature without answering', async () => {
  const other={...original,id:'88888888-8888-4888-8888-888888888888',text:'Keep the door of the shop open in winter.'};
  vi.mocked(listInspirationReviews).mockResolvedValue([original,other]);
  await open();
  expect(world.container.querySelector('.jar-char-bubble')?.textContent, 'the question is not in the creature\'s bubble').toContain('Does this still matter to you?');
  expect(world.container.querySelector('.jar-pick .waka-review-ask'), 'the question is loose above the card again').toBeNull();
  expect(world.container.querySelector('.jar-char-bubble.jar-pick .waka-pair-own:has(+ .jar-char-bubble-reading)')?.textContent, 'what is asked about is not over the question').toContain(original.text);
  expect(world.container.querySelector('.jar-pick--low, .jar-char-say--review'), 'the dark slip under the creature came back').toBeNull();
  expect(world.container.querySelectorAll('.jar-char-bubble'), 'the creature has two bubbles up').toHaveLength(1);
  expect(document.querySelector('.waka-surface-strip .waka-surface-back'), 'the corner X came back').toBeNull();
  const think = vi.spyOn(sim(), 'think');
  await act(async () => button('Later').click()); await settle();
  expect(world.container.querySelector('.jar-pick-slip'), 'Later did not leave the sitting').toBeNull();
  expect(reviewInspiration, 'Later answered the card').not.toHaveBeenCalled();
  expect(think, 'the glasses stayed on').toHaveBeenLastCalledWith(false);
  /* The next sitting that day asks the other one, and the creature, pressed
     while it asks, leaves the same way. That is no "later": it is asked again. */
  await diveIntoReview(world.container, world.step);
  expect(world.container.textContent).toContain(other.text); expect(world.container.textContent).not.toContain(original.text);
  const creature = world.container.querySelector<HTMLButtonElement>('.jar-char-press');
  await act(async () => creature!.click()); await settle();
  expect(world.container.querySelector('.jar-pick-slip'), 'the creature did not leave the sitting').toBeNull();
  await diveIntoReview(world.container, world.step);
  expect(world.container.textContent, 'leaving by the creature put it off').toContain(other.text);
  expect(reviewInspiration).not.toHaveBeenCalled();
});
