/** Programs full of people and what they put in them, made at random from a number, so one that fails can be made again. */
import { createHash } from 'node:crypto';
import type { Sql } from 'postgres';

/** A small repeatable source of chance (mulberry32). */
export function chance(seed: number): () => number {
  let state = seed >>> 0;
  return () => { state = (state + 0x6D2B79F5) >>> 0; let t = state; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
/** Ids made from the number too: whom a true tie falls to goes by the ids, and a program that fails is then the same one again. */
const idOf = (what: string) => { const hex = createHash('sha256').update(what).digest('hex'); return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`; };
const WORDS = ['foghorn', 'lantern', 'kelp', 'harbour', 'rope', 'tide', 'soup', 'launch', '등대', '밧줄은', '안개', '수프를', '파도', 'gull', 'mast', 'reef', 'dune', '모래'];
const LINKS = ['https://example.com/a?utm_source=x', 'http://www.example.com/a/', 'https://example.com/b', 'https://example.com/c?v=1'];

export interface ProgramOf { groupId: string; talk: string; people: string[]; saves: Array<{ id: string; by: string }> }
let made = 0;
/** `plain`: nobody blocked, stopped, nameless or twice over, and nothing judged. */
export async function programOf(sql: Sql, seed: number, { people = 12, each = 3, plain = false, width = 6 } = {}): Promise<ProgramOf> {
  const next = chance(seed), pick = <T>(of: readonly T[]) => of[Math.floor(next() * of.length)]!, name = `r${seed}x${made += 1}`;
  const accounts = await sql`INSERT INTO accounts(email) SELECT ${name} || n || '@example.test' FROM generate_series(1, ${people}) n RETURNING id`;
  const profiles = [...await sql`INSERT INTO profiles ${sql(accounts.map((row, at) => ({ id: idOf(`${name} person ${at}`), ...(!plain && at && next() < 0.06 ? { account_id: accounts[at - 1]!.id, type: 'agent' } : { account_id: row.id, type: 'human' }), name: !plain && next() < 0.06 ? ' ' : `${pick(['Ara', '도윤', 'Ben', '지민'])} ${at}` })))} RETURNING id`].map((row) => row.id as string);
  const [group] = await sql`INSERT INTO groups(name, join_code, created_by_profile_id, kind, timezone) VALUES('Winter', ${name.toUpperCase()}, ${profiles[0]!}, 'cohort', 'Asia/Seoul') RETURNING id`;
  const groupId = group!.id as string;
  await sql`INSERT INTO group_members ${sql(profiles.map((profile_id, at) => ({ group_id: groupId, profile_id, role: at ? 'member' : 'owner' })))}`;
  const talks = [...await sql`INSERT INTO group_moments(group_id, title, starts_at, ends_at) SELECT ${groupId}, 'Talk ' || n, now() - interval '2 hours', now() - interval '1 hour' FROM generate_series(1, 4) n RETURNING id`].map((row) => row.id as string);
  const vectors = Array.from({ length: 5 }, () => Array.from({ length: width }, () => Number((next() - 0.5).toFixed(6))));
  const saves: Array<{ id: string; by: string }> = [];
  const rows = profiles.flatMap((by) => Array.from({ length: Math.ceil((plain ? 1 : 0.3 + next()) * each) }, () => ({ by, text: Array.from({ length: 2 + Math.floor(next() * 5) }, () => pick(WORDS)).join(' ') + (next() < 0.5 ? ` ${Math.floor(next() * people * 2)}호실` : ''),
    via: next() < 0.15 ? 'list' : null, tender: plain ? null : next() < 0.12 ? true : next() < 0.5 ? false : null, talk: next() < 0.8 ? pick(talks) : null, link: next() < 0.3 ? pick(LINKS) : null, answered: !plain && next() < 0.1,
    vector: next() < 0.15 ? null : next() < 0.25 ? pick(vectors) : Array.from({ length: width }, () => Number((next() - 0.5).toFixed(6))), model: !plain && next() < 0.12 ? 'other' : 'one' })));
  const ids = [...await sql`INSERT INTO inspirations ${sql(rows.map((row, at) => ({ id: idOf(`${name} save ${at}`), profile_id: row.by, text: row.text, arrived_via: row.via, tender: row.tender })))} RETURNING id`].map((row) => row.id as string);
  await sql`INSERT INTO group_inspirations ${sql(rows.map((row, at) => ({ group_id: groupId, profile_id: row.by, inspiration_id: ids[at]!, group_moment_id: row.talk, created_at: new Date(Date.parse('2027-01-24T00:00:00Z') + at * 1000 + Math.floor(next() * 900)).toISOString() })))}`;
  const linked = rows.flatMap((row, at) => row.link ? [{ profile_id: row.by, inspiration_id: ids[at]!, type: 'link', url: row.link, title: next() < 0.5 ? 'A page of ropes' : null }] : []);
  if (linked.length) await sql`INSERT INTO attachments ${sql(linked)}`;
  const answered = rows.flatMap((row, at) => row.answered ? [{ profile_id: row.by, inspiration_id: ids[at]!, question: 'Why', answer: 'Private' }] : []);
  if (answered.length) await sql`INSERT INTO reflections ${sql(answered)}`;
  const all = rows.flatMap((row, at) => row.vector ? [{ profile_id: row.by, inspiration_id: ids[at]!, model: row.model, input_scope: 'personal', dimensions: width, input_hash: `h${ids[at]}`, embedding: JSON.stringify(row.vector), updated_at: new Date(Date.parse('2027-01-24T00:00:00Z') + at * 1000).toISOString() }] : []);
  for (let at = 0; at < all.length; at += 400) await sql`INSERT INTO inspiration_embeddings SELECT * FROM jsonb_populate_recordset(NULL::inspiration_embeddings, ${JSON.stringify(all.slice(at, at + 400).map((row) => ({ ...row, id: crypto.randomUUID(), created_at: row.updated_at, embedding: JSON.parse(row.embedding) })))}::text::jsonb)`;
  rows.forEach((row, at) => saves.push({ id: ids[at]!, by: row.by }));
  if (!plain) {
    for (let n = 0; n < people / 6; n += 1) { const [a, b] = [pick(profiles), pick(profiles)]; if (a !== b) await sql`INSERT INTO people_blocks(blocker_id, blocked_id) VALUES(${a}, ${b}) ON CONFLICT DO NOTHING`; }
    if (next() < 0.2) await sql`INSERT INTO people_stopped(profile_id) VALUES(${pick(profiles)}) ON CONFLICT DO NOTHING`;
  }
  return { groupId, talk: talks[0]!, people: profiles, saves };
}
