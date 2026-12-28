/** WHAT THIS MOCKS, AND WHY (gate G6): nothing. Real saves, real SQL, the real card.
 *
 * NOTHING WRITTEN FOR A MODEL REACHES A PERSON (an audit of a student's first week,
 * 2026-12-28: "Saved text: http://… Link content: …" under a reply in a Korean chat). */
import {randomUUID} from 'node:crypto';
import {afterAll,beforeAll,beforeEach,expect,it} from 'vitest';
import {createTestDatabase,type TestDatabase} from '../../test/helpers/index.js';
import {currentConversationReferences} from './conversation-context.js';
import {readConversationMaterial} from './conversation-material.js';
import {projectConversationMessages} from './conversation-replies.js';
let t:TestDatabase,profileId:string;
beforeAll(async()=>{t=await createTestDatabase();});
beforeEach(async()=>{await t.truncateAll();
  const [account]=await t.sql`INSERT INTO accounts(email) VALUES(${randomUUID()+'@example.test'}) RETURNING id`;
  profileId=(await t.sql`INSERT INTO profiles(account_id,type,name) VALUES(${account.id},'human','Fixture') RETURNING id`)[0].id;});
afterAll(()=>t?.cleanup());
type Media={type:'link'|'image'|'audio';title?:string;read?:string};
async function save(text:string,media:Media[]=[],answer?:string){
  const id=(await t.sql`INSERT INTO inspirations(profile_id,text) VALUES(${profileId},${text}) RETURNING id`)[0].id as string;
  for(const item of media)await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,title,enrichment_status,enrichment_text) VALUES(${profileId},${id},${item.type},'https://films.example.test/a?b=1',${item.title??null},${item.read?'ready':'unavailable'},${item.read??null})`;
  if(answer)await t.sql`INSERT INTO reflections(profile_id,inspiration_id,question,answer) VALUES(${profileId},${id},'What stayed?',${answer})`;
  return id;
}
const LABELS=/Saved text|Link content|Reflection|Image|Words:|transcript|https?:/;
const cases:Array<[string,string,Media[],string|undefined,string]>=[
  ['words beside a link are theirs, without its address (2026-12-28)','감독이 뺀 장면 https://films.example.test/a',[{type:'link',title:'제일 아끼는 장면',read:'편집 마지막 날'}],undefined,'감독이 뺀 장면'],
  ['only a link is its title','https://films.example.test/a',[{type:'link',title:'제일 아끼는 장면',read:'편집 마지막 날'}],undefined,'제일 아끼는 장면'],
  ['a link with no title is its site','https://films.example.test/a',[{type:'link',read:'편집 마지막 날'}],undefined,'films.example.test'],
  ['words with a picture are the words','벽에 붙어 있던 말',[{type:'image',read:'Words: 작은 방\nImage: Paper on a wall.'}],undefined,'벽에 붙어 있던 말'],
  ['words they answered about are still the words','틀린 채로 둔 문제',[],'다시 풀고 싶었다','틀린 채로 둔 문제'],
  ['a picture alone is a picture','',[{type:'image',read:'Words: 작은 방\nImage: Paper on a wall.'}],undefined,'Photo'],
  ['a recording alone is a recording','',[{type:'audio',read:'버스에서 생각났는데'}],undefined,'Recording'],
];
it.each(cases)('%s',async(_name,text,media,answer,said)=>{
  const id=await save(text,media,answer),[row]=await readConversationMaterial(t.db as never,profileId,[],[id]);
  expect(row!.quoted).toBe(said);
  /* and as the card under a reply, through the read a chat page makes */
  const chat=randomUUID(),own=randomUUID(),reply=randomUUID();
  await t.sql`INSERT INTO conversations(id,profile_id,revision) VALUES(${chat},${profileId},2)`;
  await t.sql`INSERT INTO conversation_messages(id,conversation_id,profile_id,role,content,position) VALUES(${own},${chat},${profileId},'user','왜 그랬을까',1),(${reply},${chat},${profileId},'assistant','그래서요.',2)`;
  const messages=await t.db.query.conversationMessages.findMany({where:(m,{eq})=>eq(m.conversationId,chat)});
  const asked=[{status:'ready',assistantMessageId:reply,references:[{kind:'inspiration',id,hash:row!.hash}]}] as never;
  const [card]=(await projectConversationMessages(t.db as never,profileId,chat,messages,undefined,asked)).find(message=>message.id===reply)!.citations;
  expect(card).toMatchObject({available:true,preview:said});
  if(!text.includes('감독이'))expect(card!.preview).not.toMatch(LABELS);
});
it('a citation from before a save was read says the same thing',async()=>{
  const id=await save('https://films.example.test/a',[{type:'link',title:'제일 아끼는 장면'}]);
  const {conversationHash}=await import('./conversation-context.js');
  const [old]=await t.sql`SELECT id,text,created_at::text AS "recordedAt",updated_at::text AS revision FROM inspirations WHERE id=${id}`;
  const [row]=await currentConversationReferences(t.db as never,profileId,[{kind:'inspiration',id,hash:conversationHash({id:old!.id,text:old!.text,recordedAt:old!.recordedAt,revision:old!.revision})}]);
  expect(row).toMatchObject({quoted:'제일 아끼는 장면',text:'https://films.example.test/a'});
});
