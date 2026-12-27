/** THE CHAT A LINE OPENS STANDS ON THE SAVES HOME SHOWS UNDER THAT LINE
 * (founder, 2026-12-27: "이 내용으로 대화하기 눌렀을때 이건 좀 이상한데?";
 * home showed the line with no saves and the chat showed two).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Real rows in a disposable
 * local database; home's side is read through `getLiveTopOfMind`, the
 * chat's through `prepareConversationOpening` and
 * `projectConversationOpening`, the two functions the routes call. No model. */
import {afterAll,beforeAll,expect,it} from 'vitest';
import {createTestDatabase,type TestDatabase} from '../../test/helpers/index.js';
import {getLiveTopOfMind} from '../routes/top-of-mind.js';
import {prepareConversationOpening,projectConversationOpening} from './conversation-opening.js';

let t:TestDatabase;
beforeAll(async()=>{t=await createTestDatabase();});afterAll(async()=>{await t?.cleanup();});
const LINE='You want the city and the quiet at once.';
const now=Date.now(),ago=(hours:number)=>new Date(now-hours*3_600_000).toISOString();
/** One person, one live reading, one entry citing one signal per list of saves. */
async function person(label:string,signalSaves:Array<Array<{text:string;hoursAgo:number}>>,stored?:(ids:string[][])=>string[]){
  const [account]=await t.sql`INSERT INTO accounts(email) VALUES (${`opening-ground-${label}@example.test`}) RETURNING id`;
  const [profile]=await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${account.id},'human',${label}) RETURNING id`;
  const [reading]=await t.sql`INSERT INTO top_of_minds(profile_id,version,status,reason) VALUES (${profile.id},1,'live','initial') RETURNING id`;
  const [entry]=await t.sql`INSERT INTO top_of_mind_entries(top_of_mind_id,type,body,sort_order) VALUES (${reading.id},'tension',${LINE},0) RETURNING id`;
  const ids:string[][]=[];
  for(const [index,saves] of signalSaves.entries()){
    const [signal]=await t.sql`INSERT INTO signals(profile_id,statement) VALUES (${profile.id},${`Signal ${index} of ${label}`}) RETURNING id`;
    await t.sql`INSERT INTO top_of_mind_entry_signals(entry_id,signal_id,owner_profile_id) VALUES (${entry.id},${signal.id},${profile.id})`;
    const made:string[]=[];
    for(const save of saves){
      const [row]=await t.sql`INSERT INTO inspirations(profile_id,text,created_at) VALUES (${profile.id},${save.text},${ago(save.hoursAgo)}) RETURNING id`;
      await t.sql`INSERT INTO signal_evidence(profile_id,owner_profile_id,signal_id,inspiration_id) VALUES (${profile.id},${profile.id},${signal.id},${row.id})`;
      made.push(row.id as string);
    }
    ids.push(made);
  }
  if(stored)await t.sql`UPDATE top_of_mind_entries SET ground_save_ids=${JSON.stringify(stored(ids))}::jsonb WHERE id=${entry.id}`;
  return {profileId:profile.id as string,entryId:entry.id as string,ids};
}
const home=async(profileId:string)=>((await getLiveTopOfMind(t.db as never,{profileId}))?.entries[0]?.groundSaves??[]).map(save=>save.inspirationId);
const chat=async(p:{profileId:string;entryId:string})=>{
  const binding=await prepareConversationOpening(t.db as never,p.profileId,{locale:'en-US',text:LINE,source:{kind:'top_of_mind_entry',id:p.entryId,why:true}});
  expect(binding,'the line could not be opened at all').not.toBeNull();
  const view=await projectConversationOpening(t.db as never,p.profileId,binding);
  expect(view?.available).toBe(true);
  return ((view as {sources?:Array<{id:string}>}|null)?.sources??[]).map(row=>row.id);
};

it('shows the saves home shows, in home’s order, when the line stands on a save from each signal',async()=>{
  const p=await person('each',[[{text:'The city never stops and I love it.',hoursAgo:2},{text:'Another city thought.',hoursAgo:300}],[{text:'A cabin with no signal sounds perfect.',hoursAgo:50}]]);
  const shown=await home(p.profileId);
  expect(shown.length).toBeGreaterThanOrEqual(2);
  expect(await chat(p)).toEqual(shown);
});
it('shows none when home shows none: two saves of one sitting are one moment, not a pair',async()=>{
  const p=await person('sitting',[[{text:'Hello, some things I remember from yesterday.',hoursAgo:5}],[{text:'Also there was a startup founder yesterday.',hoursAgo:5.1}]]);
  expect(await home(p.profileId),'the fixture no longer reproduces a line home shows alone').toEqual([]);
  expect(await chat(p),'the chat stood the line on saves home does not show').toEqual([]);
});
it('shows the stored pair the line was written from, as home does',async()=>{
  const p=await person('stored',[[{text:'First of the city.',hoursAgo:2},{text:'Second of the city.',hoursAgo:400}],[{text:'The cabin.',hoursAgo:50},{text:'The lake.',hoursAgo:700}]],ids=>[ids[1]![1]!,ids[0]![1]!]);
  const shown=await home(p.profileId);
  expect(shown).toEqual([p.ids[1]![1],p.ids[0]![1]]);
  expect(await chat(p)).toEqual(shown);
});
it('never reads another profile’s saves into the chat',async()=>{
  const mine=await person('mine',[[{text:'Mine one.',hoursAgo:2}],[{text:'Mine two.',hoursAgo:90}]]),theirs=await person('theirs',[[{text:'Theirs one.',hoursAgo:3}],[{text:'Theirs two.',hoursAgo:80}]]);
  const shown=await chat(mine);
  expect(shown.every(id=>mine.ids.flat().includes(id))).toBe(true);
  expect(shown.some(id=>theirs.ids.flat().includes(id))).toBe(false);
  expect(await prepareConversationOpening(t.db as never,mine.profileId,{locale:'en-US',text:LINE,source:{kind:'top_of_mind_entry',id:theirs.entryId,why:true}}),'another profile’s line opened').toBeNull();
});
