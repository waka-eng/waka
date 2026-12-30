/** WHAT THIS MOCKS, AND WHY (gate G6): nothing. Real SQL verifies owned
 * material retrieval and current-source checks; no models or network calls. */
import {afterAll,beforeAll,expect,it} from 'vitest';
import {createTestDatabase,type TestDatabase} from '../../test/helpers/index.js';
import {conversationHash,currentConversationReferences,readConversationContext} from './conversation-context.js';
let t:TestDatabase,sequence=0;
beforeAll(async()=>{t=await createTestDatabase();});
afterAll(async()=>{await t.cleanup();});
async function owner(){
  const [a]=await t.sql`INSERT INTO accounts(email) VALUES(${`chat-context-${++sequence}@example.test`}) RETURNING id`;
  const [p]=await t.sql`INSERT INTO profiles(account_id,type,name) VALUES(${a.id},'human','Fixture') RETURNING id`;
  const [i]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${p.id},'A saved moment.') RETURNING id`;
  return {profileId:p.id as string,inspirationId:i.id as string};
}
it('finds a short Korean concept in an owned reflection and invalidates edited references',async()=>{
  const f=await owner(),foreign=await owner();
  const [answer]=await t.sql`INSERT INTO reflections(profile_id,inspiration_id,question,answer)
    VALUES(${f.profileId},${f.inspirationId},'What mattered?','쉼은 일을 멈추는 것 이상의 의미가 있다.') RETURNING id`;
  await t.sql`INSERT INTO reflections(profile_id,inspiration_id,question,answer)
    VALUES(${foreign.profileId},${foreign.inspirationId},'What mattered?','쉼 FOREIGN_PRIVATE_SENTINEL')`;
  const context=await readConversationContext(t.db as never,f.profileId,'쉼');
  expect(context.inspirations).toHaveLength(1);
  const source=context.inspirations[0]!;
  expect(source.text).toContain('쉼은');expect(JSON.stringify(context)).not.toContain('FOREIGN_PRIVATE_SENTINEL');
  expect((await currentConversationReferences(t.db as never,f.profileId,[source]))[0]).not.toBeNull();
  expect(await currentConversationReferences(t.db as never,foreign.profileId,[source])).toEqual([null]);
  await t.sql`UPDATE reflections SET answer='지금은 다른 의미로 생각한다.' WHERE id=${answer.id}`;
  expect(await currentConversationReferences(t.db as never,f.profileId,[source])).toEqual([null]);
});
it('uses a corrected transcript instead of the superseded machine transcript',async()=>{
  const f=await owner();
  await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,content_type,size,enrichment_status,enrichment_kind,enrichment_text,transcript_correction)
    VALUES(${f.profileId},${f.inspirationId},'audio','https://example.test/audio.webm','audio/webm',100,'ready','audio_transcription','I want marathon training.','I want pottery practice.')`;
  const context=await readConversationContext(t.db as never,f.profileId,'pottery');
  expect(context.inspirations).toHaveLength(1);
  expect(context.inspirations[0]!.text).toContain('I want pottery practice.');
  expect(context.inspirations[0]!.text).not.toContain('marathon');
  expect((await readConversationContext(t.db as never,f.profileId,'marathon')).inspirations).toHaveLength(0);
  const reference=context.inspirations[0]!;
  await t.sql`UPDATE attachments SET transcript_correction='I changed my view on this.' WHERE profile_id=${f.profileId}`;
  expect(await currentConversationReferences(t.db as never,f.profileId,[reference])).toEqual([null]);
});
it('preserves old plain-text citation hashes and offsets without upgrading their content',async()=>{
  const f=await owner();
  const [row]=await t.sql`SELECT id,text,created_at::text AS "recordedAt",updated_at::text AS revision FROM inspirations WHERE id=${f.inspirationId}`;
  const reference={kind:'inspiration' as const,id:f.inspirationId,hash:conversationHash(row),quoteStart:2,quoteLength:5};
  const [current]=await currentConversationReferences(t.db as never,f.profileId,[reference]);
  expect(current?.text).toBe('A saved moment.');expect(current?.hash).toBe(reference.hash);
  await t.sql`UPDATE inspirations SET text='Different words.' WHERE id=${f.inspirationId}`;
  expect(await currentConversationReferences(t.db as never,f.profileId,[reference])).toEqual([null]);
});
it('includes ready image and link material with provenance but excludes unavailable text',async()=>{
  const f=await owner();
  await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,content_type,size,enrichment_status,enrichment_kind,enrichment_text) VALUES
    (${f.profileId},${f.inspirationId},'image','https://example.test/picture.png','image/png',100,'ready','image_description','A quiet woodland landscape.'),
    (${f.profileId},${f.inspirationId},'link','https://example.test/article','text/html',100,'ready','page_body','A woodland walk can invite observation.'),
    (${f.profileId},${f.inspirationId},'image','https://example.test/failed.png','image/png',100,'failed','image_description','UNAVAILABLE_SENTINEL')`;
  const context=await readConversationContext(t.db as never,f.profileId,'woodland');
  expect(context.inspirations).toHaveLength(1);
  expect(context.inspirations[0]!.text).toContain('Image description (generated)');
  expect(context.inspirations[0]!.text).toContain('Link content');
  expect(JSON.stringify(context)).not.toContain('UNAVAILABLE_SENTINEL');
});
it('bounds per-source excerpts and total inspiration context even for long material',async()=>{
  const f=await owner();
  for(let n=0;n<8;n++)await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${f.profileId},${'woodland '.repeat(1000)})`;
  const context=await readConversationContext(t.db as never,f.profileId,'woodland');
  expect(context.inspirations.length).toBeGreaterThan(0);expect(context.inspirations.length).toBeLessThanOrEqual(6);
  expect(context.inspirations.reduce((sum,row)=>sum+row.text.length,0)).toBeLessThanOrEqual(4000);
  for(const source of context.inspirations){expect(source.text.length).toBeLessThanOrEqual(1600);expect(source.truncated).toBe(true);}
});
it('pins the picked keep ahead of retrieval, ignores a foreign one and leaves citation reads closed',async()=>{
  // The founder's case, reproduced exactly: the keep they clicked shares no
  // word with the sentence they typed about it, so neither lexical nor
  // semantic retrieval has any reason to return it. If the pin is a ranking
  // nudge rather than a pin, this test is how that shows up.
  const f=await owner(),foreign=await owner();
  const [picked]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${f.profileId},'Ferry timetable, Ulleungdo.') RETURNING id`;
  const [matching]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${f.profileId},'Woodland paths are good for thinking.') RETURNING id`;
  const [stranger]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${foreign.profileId},'FOREIGN_PICKED_SENTINEL') RETURNING id`;
  expect((await readConversationContext(t.db as never,f.profileId,'woodland')).inspirations.map(row=>row.id)).toEqual([matching.id]);
  // Pinned: present though unmatched, and FIRST so its 1600 characters are
  // taken off the allowance before anything retrieval found.
  const pinned=await readConversationContext(t.db as never,f.profileId,'woodland',undefined,null,picked.id);
  expect(pinned.inspirations.map(row=>row.id)).toEqual([picked.id,matching.id]);
  expect(pinned.inspirations[0]!.text).toContain('Ferry timetable');
  // A keep nothing matches at all still arrives: the empty-retrieval case is
  // the one the rail produces most often, and the early return inside
  // `readConversationMaterial` for an empty id list is easy to fall into.
  expect((await readConversationContext(t.db as never,f.profileId,'nothing here matches',undefined,null,picked.id)).inspirations.map(row=>row.id)).toEqual([picked.id]);
  // Already in front: the same answer, and no reordering that could drop it.
  expect((await readConversationContext(t.db as never,f.profileId,'ferry timetable',undefined,null,picked.id)).inspirations.map(row=>row.id)).toEqual([picked.id]);
  // CLEARED. `null` is a reachable state, not an unfilled one, so it must read
  // exactly like a conversation that never had a pin.
  expect((await readConversationContext(t.db as never,f.profileId,'woodland',undefined,null,null)).inspirations.map(row=>row.id)).toEqual([matching.id]);
  // Another profile's id is not a smaller result, it is no result: the pin
  // reads through the same owner predicate every other source does. The
  // composite FK makes storing this impossible; this proves the reader does
  // not trust that for its own correctness.
  const foreignPin=await readConversationContext(t.db as never,f.profileId,'woodland',undefined,null,stranger.id);
  expect(foreignPin.inspirations.map(row=>row.id)).toEqual([matching.id]);
  expect(JSON.stringify(foreignPin)).not.toContain('FOREIGN_PICKED_SENTINEL');
  // THE HISTORICAL-CITATION PATH STAYS CLOSED. `referenceIds` asks for an
  // exact set so an old citation can be reopened and its hash reproved; an
  // extra pinned source here would spend the shared allowance of the very
  // record being reopened and could report an unchanged citation as changed.
  const citation=(await readConversationContext(t.db as never,f.profileId,'woodland')).inspirations[0]!;
  const reopened=await readConversationContext(t.db as never,f.profileId,'',[citation],null,picked.id);
  expect(reopened.inspirations.map(row=>row.id)).toEqual([matching.id]);
  expect((await currentConversationReferences(t.db as never,f.profileId,[citation]))[0]).not.toBeNull();
});
/* A SAVE LEFT OUT OF MEMORY, ONE RULE FOR BOTH BRANCHES (2026-12-26;
   conversation-material.ts): still shown to its owner, never reached for
   by the machine. The word search stops finding it; the id read the machine
   makes for itself refuses it; the citation under an earlier reply, which
   the person's own record names, still opens with its words. */
it('a save left out of memory is not found by the search, not read by the machine\'s own id read, and its earlier citation still opens',async()=>{
  const {readConversationMaterial}=await import('./conversation-material.js');
  const f=await owner();
  const [save]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${f.profileId},'The lighthouse keeper logs every ship by hand.') RETURNING id`;
  const citation=(await readConversationContext(t.db as never,f.profileId,'lighthouse')).inspirations[0]!;
  expect(citation.id).toBe(save.id);
  await t.sql`UPDATE inspirations SET memory_excluded_at=now() WHERE id=${save.id}`;
  // The machine choosing what to read: the search, and its own re-read by id.
  expect((await readConversationContext(t.db as never,f.profileId,'lighthouse')).inspirations).toEqual([]);
  expect(await readConversationMaterial(t.db as never,f.profileId,['lighthouse'])).toEqual([]);
  expect(await readConversationMaterial(t.db as never,f.profileId,[],[save.id as string],{inMemoryOnly:true})).toEqual([]);
  // The person's own record naming it: the card under the earlier reply still shows their words.
  const [reopened]=await currentConversationReferences(t.db as never,f.profileId,[citation]);
  expect(reopened).toMatchObject({id:save.id,text:'The lighthouse keeper logs every ship by hand.'});
  // Only a deleted save's card lets go.
  await t.sql`DELETE FROM inspirations WHERE id=${save.id}`;
  expect(await currentConversationReferences(t.db as never,f.profileId,[citation])).toEqual([null]);
});
it('does not bring something WAKA leaves alone into a talk of something else, and brings it when they write of that very thing',async()=>{
  const f=await owner();
  const save=async(text:string,tender:boolean|null)=>(await t.sql`INSERT INTO inspirations(profile_id,text,tender) VALUES(${f.profileId},${text},${tender}) RETURNING id`)[0]!.id as string;
  const hit=await save('아빠한테 맞았다',null),chair=await save('아빠 의자를 창가에 그대로 뒀다',true),fishing=await save('아빠랑 낚시 갔던 새벽',false);
  await save('민수한테 못 한 말이 있다',true);
  const found=async(question:string,pinned?:string)=>(await readConversationContext(t.db as never,f.profileId,question,undefined,null,pinned)).inspirations.map(row=>row.id).sort();
  /* Only who is in both: the one nobody has judged goes by the lists. */
  expect(await found('아빠 생일 선물 뭐가 좋을까')).toEqual([fishing]);
  expect(await found('민수 생일인데 뭐 하지')).toEqual([]);
  /* That very thing. */
  expect(await found('창가에 둔 아빠 의자가 자꾸 보여')).toEqual([chair,fishing].sort());
  expect(await found('어제 아빠한테 또 맞았어')).toContain(hit);
  /* A chat opened on it has it, whatever they write; and a citation of it still opens. */
  expect(await found('아빠 생일 선물 뭐가 좋을까',hit)).toEqual([hit,fishing].sort());
  expect((await readConversationContext(t.db as never,f.profileId,'',[{kind:'inspiration',id:chair,hash:'x'}])).inspirations.map(row=>row.id)).toEqual([chair]);
});
