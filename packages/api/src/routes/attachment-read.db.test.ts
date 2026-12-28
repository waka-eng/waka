/** WHAT THIS MOCKS, AND WHY (gate G6): `authMiddleware` supplies fixture
 * principals and `getS3` uses local dummy credentials; `attachmentHead` stands in for the
 * store's answer about an upload. Routes, disposable SQL
 * and presigning run unchanged, without network/object reads. */
import { randomUUID } from 'node:crypto';
import { Hono } from 'hono';
import { afterAll, beforeEach, expect, it, vi } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../../test/helpers/index.js';
import { createAttachmentRoutes } from './attachments.js';
import type { AuthEnv } from '../lib/middleware.js';
let t: TestDatabase, sequence = 0;
beforeEach(async () => { t ??= await createTestDatabase(); await t.truncateAll();
  vi.stubEnv('ATTACHMENTS_BUCKET','read-fixture'); vi.stubEnv('ATTACHMENTS_ENDPOINT','http://127.0.0.1:8792'); });
afterAll(async () => { vi.unstubAllEnvs(); await t?.cleanup(); });
async function person() {
  const [account] = await t.sql`INSERT INTO accounts(email) VALUES (${`attachment-read-${++sequence}@example.test`}) RETURNING id`;
  const [profile] = await t.sql`INSERT INTO profiles(account_id,type,name) VALUES (${account.id},'human','Reader') RETURNING id`;
  const app = new Hono<AuthEnv>(); app.route('/api/attachments',createAttachmentRoutes({getDatabase:()=>t.db as never,
    attachmentHead:async()=>({ContentLength:500_000,ContentType:'image/jpeg'}),authMiddleware:async(c,next)=>{c.set('session',{sessionId:randomUUID(),account:{id:account.id,email:'reader@example.test'},
      profile:{id:profile.id,accountId:account.id,type:'human',name:'Reader',preferredLocale:'en-US'}});await next();}}));
  return {app,id:profile.id as string};
}
async function audio(profileId:string) {
  const [source]=await t.sql`INSERT INTO inspirations(profile_id,text,visibility) VALUES (${profileId},'','public') RETURNING id`;
  const key=`profiles/${profileId}/attachments/1-audio.webm`;
  const [file]=await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,s3_key,content_type,size)
    VALUES (${profileId},${source.id},'audio','https://example.invalid/private.webm',${key},'audio/webm',100) RETURNING id`;
  return {id:file.id as string,sourceId:source.id as string,key};
}
it('signs the current owner file and makes the read non-cacheable',async()=>{
  const owner=await person(),file=await audio(owner.id);
  const response=await owner.app.request(`/api/attachments/${file.id}/url`); expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toContain('no-store');
  const result=await response.json() as {attachmentId:string;url:string;expiresAt:string};
  expect(result.attachmentId).toBe(file.id);
  expect(new URL(result.url).pathname).toBe(`/read-fixture/${file.key}`);
  expect(new URL(result.url).searchParams.get('X-Amz-Expires')).toBe('300');
  expect(Date.parse(result.expiresAt)).toBeGreaterThan(Date.now());
});
it('a public inspiration does not give a different account access to raw audio',async()=>{
  const owner=await person(),other=await person(),file=await audio(owner.id);
  expect((await other.app.request(`/api/attachments/${file.id}/url`)).status).toBe(404);
});
it('deletion withdraws new read URLs and malformed identifiers fail before a lookup',async()=>{
  const owner=await person(),file=await audio(owner.id);
  await t.sql`DELETE FROM inspirations WHERE id=${file.sourceId}`;
  expect((await owner.app.request(`/api/attachments/${file.id}/url`)).status).toBe(404);
  expect((await owner.app.request('/api/attachments/not-an-id/url')).status).toBe(400);
});
it('a changed browser account cannot mint an upload for the previous account draft',async()=>{
  const first=await person(), second=await person();
  const body={filename:'Photo.png',contentType:'image/png',size:50};
  const post=(app: typeof first.app,profile:string)=>app.request(`/api/attachments/presign?profile=${profile}`,{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  expect((await post(second.app,first.id)).status).toBe(404);
  const response=await post(first.app,first.id); expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({profileId:first.id});
});

/* A stored document that a browser would RUN (an SVG, anything text that is
   not plain) is handed over as a download, never opened as a page on the
   file host (security review, 2026-12-27). A photo or a recording is not
   touched. */
it('hands an active document over as a download and leaves a recording alone',async()=>{
  const owner=await person(),sound=await audio(owner.id);
  const stored=async(contentType:string|null)=>{
    const [file]=await t.sql`INSERT INTO attachments(profile_id,inspiration_id,type,url,s3_key,content_type,size)
      VALUES (${owner.id},${sound.sourceId},'file','https://example.invalid/private',${`profiles/${owner.id}/attachments/${randomUUID()}`},${contentType},100) RETURNING id`;
    const response=await owner.app.request(`/api/attachments/${file.id}/url`);expect(response.status).toBe(200);
    return new URL((await response.json() as {url:string}).url).searchParams;
  };
  const svg=await stored('image/svg+xml');
  expect(svg.get('response-content-disposition')).toBe('attachment');
  expect(svg.get('response-content-type')).toBeNull();
  for(const type of ['text/html','TEXT/HTML; charset=utf-8','text/xml','application/xhtml+xml',null]){
    const page=await stored(type);
    expect(page.get('response-content-disposition')).toBe('attachment');
    expect(page.get('response-content-type')).toBe('application/octet-stream');
  }
  for(const type of ['audio/webm','image/png','application/pdf','text/plain']){
    const plain=await stored(type);
    expect(plain.get('response-content-disposition')).toBeNull();
    expect(plain.get('response-content-type')).toBeNull();
  }
});

/* A LIST NEVER OPENS THE WHOLE PHOTOGRAPH (2026-12-28): the small one made
   beside it is read by who may read it, and goes when it goes. */
it('keeps the small picture on the picture, as private as it and gone with it',async()=>{
  const owner=await person(),other=await person(),small=`data:image/jpeg;base64,/9j/${'A'.repeat(400)}`;
  const [source]=await t.sql`INSERT INTO inspirations(profile_id,text) VALUES (${owner.id},'') RETURNING id`;
  const attach=(extra:object={},n=1)=>owner.app.request('/api/attachments',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({type:'image',inspirationId:source.id,key:`profiles/${owner.id}/attachments/${n}-a.jpg`,contentType:'image/jpeg',size:500_000,...extra})});
  const made=await attach({small});expect(made.status).toBe(201);
  const said=await made.text();expect(said,'the row as it is served does not carry it').not.toContain('/9j/');
  const id=(JSON.parse(said) as {attachment:{id:string}}).attachment.id;
  const read=async(who:typeof owner,of=id,size='?size=small')=>{const response=await who.app.request(`/api/attachments/${of}/url${size}`);return [response.status,response.headers.get('cache-control'),(await response.json() as {url?:string}).url];};
  expect(await read(owner)).toEqual([200,'private, no-store',small]);
  expect((await read(owner,id,''))[2]).toMatch(/^http:\/\/127\.0\.0\.1:8792\//);
  expect(await read(other)).toEqual([404,'private, no-store',undefined]);
  const older=(await (await attach({},2)).json() as {attachment:{id:string}}).attachment.id;
  expect((await read(owner,older))[2],'one with no small picture opens whole').toMatch(/^http:/);
  for(const bad of ['data:image/svg+xml;base64,/9j/AAAA','data:image/jpeg;base64,PHN2Zz4=','https://example.test/x.jpg',`data:image/jpeg;base64,/9j/${'A'.repeat(24_000)}`])
    expect((await attach({small:bad},3)).status,bad.slice(0,40)).toBe(400);
  await t.sql`DELETE FROM inspirations WHERE id=${source.id}`;
  expect((await read(owner))[0]).toBe(404);
  expect((await t.sql`SELECT count(*)::int AS n FROM attachments WHERE small_picture IS NOT NULL`)[0]!.n).toBe(0);
});
