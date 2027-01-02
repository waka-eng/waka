/**
 * THE WORLD'S DATA LAYER — AND IT SPEAKS THE CANON'S WORDS, NOT ITS OWN.
 *
 * `docs/data-model.md` is the vocabulary of record. This module is where the
 * three layers become the three vertical sections of the world:
 *
 *   layer 1  inspiration   → THE FIELD          one orb each, below you
 *   layer 2  signal        → THE SKY            statements still forming
 *   layer 3  top of mind   → HEADQUARTERS       what you stand in
 *
 * THIS FILE USED TO BE THE TRANSLATION, AND IT IS NOT ANY MORE. It carried a
 * second vocabulary — an inspiration was a `WorldCapture`, a signal was a
 * `WorldPattern`, the loaders were `loadField` / `loadSky` /
 * `loadHeadquarters` — so every reader had to hold two words for one thing
 * and this module was the only place they met. That is now gone: the types
 * and functions here use the canon's nouns, and one word runs from the
 * Postgres column through the route to the view model.
 *
 * `field`, `sky` and `headquarters` survive, but only as the words for WHERE
 * a layer is DRAWN. They belong in the UI and in comments like this one, and
 * never in a type name, a function name or a path — because a person standing
 * in the world sees a field, while the thing being fetched is an inspiration.
 *
 * The `World` prefix stays and is doing work: `Inspiration` is the view
 * model, `ApiInspiration` is the payload, and the two differ (see `isPublic`
 * below, which is a deliberate lossy flatten of the canon's `visibility`).
 *
 * What the canon took away, and what the world must therefore stop drawing:
 *
 *   - An inspiration has no score. There is no `resonanceScore`, no five-axis
 *     `signalScores`. Aliveness is computed from time and attention alone,
 *     which was always the honest input — and it is computed in
 *     `lib/aliveness.ts` and spent by `space/inspiration/field.ts`, never
 *     here; see the tombstone below for why this file does not own it.
 *   - An inspiration is never shared as itself into another account at all,
 *     and since 2026-10-12 there is nowhere for one to go: rooms were the
 *     only crossing and the founder removed them ("방 없애"). An orb in the
 *     field has no out-loud/held state to render.
 *   - An inspiration cited no room even then. Rooms consumed SIGNALS, so
 *     "where else this led" was a property of the signal above a memory and
 *     never of the memory below — which is why `sharedGroupIds` lived on
 *     `Signal` and not here, and why removing rooms takes nothing off this
 *     type.
 */

import { standingId } from './lines-read';
import { HOME_FIRST_PAGE, HOME_PATTERNS, takeAhead } from './home-ahead';
import {
  fetchInspiration,
  fetchInspirationPage,
  fetchSignal,
  fetchSignals,
  fetchTopOfMind,
  type ApiAttachment,
  type ApiAttachmentSummary,
  type ApiInspiration,
  type ApiInspirationKind,
  type ApiInspirationVisibility,
  type ApiInspirationSource,
  type ApiSignal,
  type ApiSignalEvidence,
  type ApiAsked,
  type ApiTopOfMind,
  fetchTopOfMindVersion,
  type ApiTopOfMindEntry,
  type ApiGroundSave,
  type ApiStates,
  type ApiTopOfMindEntryType,
} from "./api";

import type { LineReaction } from './line-reactions';
import { inspirationPreview } from './inspiration-preview';
import {fetchInspirationSnapshot} from './api/inspirations';
import {ApiError} from './api';
import {inspirationSnapshotFingerprint,readInspirationSnapshot} from './inspiration-snapshots';
import type {ProfileStorageScope} from './profile-storage';

const ms = (iso: string | null | undefined): number => {
  if (!iso) return 0;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : 0;
};

/* ---------------------------------------------------------------- layer 1 */

/**
 * ONE INSPIRATION — one orb in the field.
 *
 * `capturedMs` and `updatedMs` are milliseconds because every consumer in the
 * world is arithmetic (decay, the dial, the sort). Parsing once here keeps
 * `Date.parse` out of the frame loop, which is a standing rule.
 */
export interface Inspiration {
  id: string;
  preview: string;
  /** How a search found it, and the part of a recording it was found in. */
  foundBy?: 'time' | 'words'; heard?: string;
  /** The session of a program it was added from; several of one day stand together under its name. */
  fromProgram?: { key: string; title: string; at?: string };
  /**
   * Whether anything beyond this account can see it.
   *
   * WHAT IT MEANT UNTIL 2026-10-12: whether the ROOMS this account belonged
   * to could see it. Rooms are gone (founder: "방 없애") and the column is
   * deliberately untouched — the API still stores and returns `visibility`,
   * and the founder has an open question about whether that axis means
   * anything now. Nothing in this world renders it either way.
   *
   * A DELIBERATE, LOSSY TRANSLATION. The canon names this `visibility` and
   * types it as an enum (`private` | `public`) precisely so it can grow —
   * `docs/data-model.md` owns that vocabulary. The world flattens it to a
   * boolean because the field has exactly one question to ask of a memory:
   * does it leave this wall.
   *
   * The cost, stated so nobody discovers it: if the canon ever adds a third
   * value, `visibility === "public"` quietly reads it as false. That fails
   * CLOSED, which is the right direction for a privacy flag — but it fails
   * silently, so a new value means revisiting this line.
   */
  isPublic: boolean;
  kind: ApiInspirationKind | null;
  /** Whose initiative this was: the person's words, or an agent's own note. */
  source: ApiInspirationSource;
  capturedMs: number;
  updatedMs: number;
  attachments: ApiAttachmentSummary[];
  /** Saved answers attached to this inspiration; skipped prompts do not mark it reflected. */
  reflectionCount: number;
  /**
   * WHAT THIS KEEP IS ABOUT, in one or two words, read off the keep itself.
   *
   * Not a folder and not a tag: nothing is filed and nothing is applied by
   * hand. Saving has to cost nothing, and a taxonomy a person maintains is a
   * cost charged at exactly the moment the product promises not to charge
   * one — so this is derived, the same way a claim is.
   *
   * `null` until it has been read, and `null` forever for anything the
   * reading could not place. The archive page groups by it and shows the row
   * of tabs only once there is more than one; an unplaced keep is in "all"
   * and in nothing else, which is the honest place for it.
   */
  category: string | null;
}

/** One inspiration, opened: the words in full and what was hanging off them. */
export interface InspirationDetail extends Inspiration {
  conversationOrigin?:ApiInspiration['conversationOrigin'];
  text: string;
  reflections: Array<{
    id: string;
    question: string;
    answer: string | null;
    skipped: boolean;
    createdMs: number;
  }>;
  /** Enrichment is machine-derived and is never printed as the person's
      words — the panel labels it, or does not show it. */
  enrichment: Array<{ attachmentId: string; kind: string | null; text: string }>;
  /* NO PICTURE COMES DOWN WITH A MEMORY, and the absence is the point.
     `imageUrl` stood here — an attached image, or the preview a linked page
     declared, which is its `og:image`. It was carried to the client so the
     field could draw it ON THE ORB, and that is what put a LinkedIn logo in
     the founder's world: a link to a company page declares the company's
     logo, and the world filled with other people's brands over the one
     channel that carries meaning.
     The drawing went on 2026-09-08 (#318). This is the pipe that fed it,
     found still connected four days later when the founder asked for the
     root cause: produced on every memory, read by nothing. A field named
     `imageUrl` sitting on every row is an invitation to draw it again, so it
     goes too. Held by `no-picture-reaches-the-field.test.ts`. */
}

/* ---------------------------------------------------------------- layer 2 */

/**
 * ONE SIGNAL — one body in the sky.
 *
 * `status` is the vertical story the founder chose: `emerging` is still
 * forming overhead, `active` is what headquarters is standing on, `retired`
 * has sunk. `confidence` is the light. `evidenceCount` is the orbit's mass,
 * and the evidence itself (with the reason it was read that way) arrives only
 * when a signal is opened — the sky never fetches what it cannot draw.
 */
export interface Signal {
  id: string;
  inspirationIds?:string[];
  statement: string;
  status: ApiSignal["status"];
  confidence: number;
  evidenceCount: number;
  lastEvidenceMs: number;
  createdMs: number;
  /** A human edited the words: the server keeps feeding it but never rewrites. */
  locked: boolean;
  /** Every inspiration behind it is gone; only the lock is keeping it here. */
  unsupported: boolean;
  /* `sharedGroupIds` IS GONE — the rooms this signal had been shared into.
     It was the one field that could make a memory's light say "something you
     said out loud rests on this" (`FIELD_FLOOR_IN_GROUP`, now also gone),
     and the server no longer computes it: rooms were removed on 2026-10-12
     (founder: "방 없애"). Inspirations never appeared in a room at all — only
     the patterns above them crossed. */
}

/** What a signal rests on, and why it was read that way. */
export interface Evidence {
  /** Whose evidence this is. Carried so the field can look back UP: a memory
      learns what it is for from the signals that cite it, and needs to name
      them. */
  signalId: string;
  inspirationId: string;
  preview: string;
  /** The words that carried the reading, when the server named them. */
  quote: string | null;
  /** Whose words the quote is — the person's own ("own") or the page behind
      their link ("enrichment"). Null means the quote predates the server's
      span verification: the surface must not light it as a read span. */
  quoteSource: "own" | "enrichment" | null;
  quoteReflectionId?: string | null;
  /** "얘가 이걸 만든 이유가 이거다" — the explainability pointer, rendered
      on the orbit rather than restated as a sentence. */
  reason: string | null;
  createdMs: number;
}

export interface SignalDetail extends Signal {
  evidence: Evidence[];
  reviewEvidence: NonNullable<Awaited<ReturnType<typeof fetchSignal>>['reviewEvidence']>;
}

/* ---------------------------------------------------------------- layer 3 */

/**
 * ONE STATEMENT inside the artifact. The artifact is the unit — there is
 * exactly one top of mind per profile — so headquarters shows the artifact's
 * entries, never a list of competing artifacts.
 */
export interface Entry {
  id: string;
  type: ApiTopOfMindEntryType;
  /** What home says: the line, or the person's own words where they put it right. */
  body: string;
  /** The line WAKA wrote, crossed out, when `body` is what they said is closer. */
  old?: string;
  belief: string | null;
  prompt: string | null;
  locked: boolean;
  pinned: boolean;
  dismissed: boolean;
  sortOrder: number;
  /** The signals beneath this statement, named. This is the provenance the
      headquarters peek draws, and it points at layer 2 — not at inspirations.
      `answered` is the ground's ratified standing: the owner has spoken to it
      (a verdict, a star) — false while only the machine believes it. */
  citedSignals: Array<{ id: string; statement: string; statementRevision?: string; answered: boolean; locked: boolean; contested: boolean }>;
  /** The saves this statement rests on, as the server chose them
      (2026-12-26); empty when it stands alone or the server is older. */
  groundSaves?: ApiGroundSave[];
  /** What those saves have in common, as its writer said it. */
  inCommon?: string | null;
  /** What the person might ask next under it; the first is also the words of home's act. */
  asks?: string[];
  /** The chat that already stood on it when this was read. */
  chatId?: string | null;
  createdMs: number;
  supportChanged?: boolean;
  /** What this line, which asks, rests on, said as a statement (`stated-for`); undefined from an older server. */
  states?: ApiStates | null;
  /** On the first line: what else can be said first on a later day (`home-lines`). */
  also?: ApiStates[];
  /** What they felt at this line (`line-reactions`). */
  reaction?: LineReaction | null;
  /** Said the old way: not shown behind the first. */ notBehind?: boolean;
  /** Its writer's own word for what the sentence does (`line-answers`); absent on one from before. */ does?: string | null;
  /** Home's first line when it is not one of the reading's own (`home-lines`). `id` is
      then that of the pattern, the line of an earlier reading, the principle or the early guess. */
  from?: 'signal' | 'earlier' | 'principle' | 'guess' | 'nothing';
  /** What an early guess rests on. */
  saveIds?: string[];
}

export interface TopOfMind {
  id: string;
  version: number;
  reason: ApiTopOfMind["reason"];
  createdMs: number;
  entries: Entry[];
  supportChanged?: boolean;
  generationRevision?: string;
  profileId?: string;
  /** The server keeps which lines were seen and opened (`lib/line-met.ts`). */
  lineReports: boolean;
  /** It keeps which questions were on screen, and may bring one back (`ApiAsked`). */
  questionReports?: boolean;
  asked?: ApiAsked | null;
  felt?: ApiTopOfMind["felt"];
  /** Home says so when all of it was read on an earlier day (`all-read`). */
  allReadReports?: boolean;
}

/* ------------------------------------------------------------- conversion */

export function toInspiration(row: {
  id: string;
  textPreview: string;
  kind: ApiInspirationKind | null;
  source: ApiInspirationSource;
  createdAt: string;
  updatedAt: string;
  visibility?: ApiInspirationVisibility;
  attachmentSummary: ApiAttachmentSummary[];
  reflectionCount: number;
  category?: string | null;
  foundBy?: 'time' | 'words'; heard?: string; fromProgram?: { key: string; title: string; at?: string };
}): Inspiration {
  return {
    id: row.id,
    ...(row.foundBy ? { foundBy: row.foundBy } : {}), ...(row.heard ? { heard: row.heard } : {}), ...(row.fromProgram ? { fromProgram: row.fromProgram } : {}),
    preview: inspirationPreview(row.textPreview, row.attachmentSummary),
    /* absent means private: an older payload must never read as published */
    isPublic: row.visibility === "public",
    kind: row.kind,
    source: row.source,
    category: row.category ?? null,
    capturedMs: ms(row.createdAt),
    updatedMs: ms(row.updatedAt) || ms(row.createdAt),
    attachments: Array.isArray(row.attachmentSummary) ? row.attachmentSummary : [],
    reflectionCount: row.reflectionCount ?? 0,
  };
}

export function toSignal(row: ApiSignal): Signal {
  return {
    id: row.id,
    ...(row.inspirationIds?{inspirationIds:row.inspirationIds}:{}),
    statement: row.statement,
    status: row.status,
    confidence: typeof row.confidence === "number" ? row.confidence : 0,
    evidenceCount: row.evidenceCount ?? 0,
    lastEvidenceMs: ms(row.lastEvidenceAt),
    createdMs: ms(row.createdAt),
    locked: Boolean(row.locked),
    unsupported: Boolean(row.unsupported),
  };
}

function toEvidence(signalId: string, row: ApiSignalEvidence): Evidence {
  return {
    signalId,
    inspirationId: row.inspirationId,
    preview: row.preview,
    quote: row.quote ?? null,
    quoteSource: row.quoteSource ?? null,
    quoteReflectionId: row.quoteReflectionId ?? null,
    reason: row.reason ?? null,
    createdMs: ms(row.createdAt),
  };
}

function toEntry(row: ApiTopOfMindEntry): Entry {
  return {
    supportChanged: row.supportChanged === true,
    id: row.id,
    type: row.type,
    body: row.closer?.trim() || row.body,
    ...(row.closer?.trim() ? { old: row.body } : {}),
    belief: row.belief ?? null,
    prompt: row.prompt ?? null,
    locked: Boolean(row.locked),
    pinned: Boolean(row.pinned),
    dismissed: Boolean(row.dismissed),
    sortOrder: row.sortOrder ?? 0,
    /* an older payload without the standing must read as unanswered — dim is
       the honest default, never falsely lit */
    citedSignals: Array.isArray(row.citedSignals)
      ? row.citedSignals.map((c) => ({
          ...c,
          answered: Boolean(c.answered),
          /* a payload from before the server sent this reads as unlocked,
             which is the safe way round: it offers no way back rather than
             offering one that would fail */
          locked: Boolean(c.locked),
          /* same safe direction: an older payload reads as settled — a
             false calm until the next fetch, never a false dispute */
          contested: Boolean(c.contested),
        }))
      : [],
    groundSaves: Array.isArray(row.groundSaves) ? row.groundSaves : [],
    ...(typeof row.inCommon === 'string' && row.inCommon.trim() ? { inCommon: row.inCommon.trim() } : {}),
    asks: Array.isArray(row.opening?.asks) ? row.opening.asks.filter((ask) => typeof ask === 'string' && ask.trim().length > 0).slice(0, 3) : [],
    chatId: typeof row.chatId === 'string' ? row.chatId : null,
    createdMs: ms(row.createdAt),
    ...(row.states !== undefined ? { states: row.states } : {}),
    ...(row.notBehind === true ? { notBehind: true } : {}),
    ...(Array.isArray(row.also) ? { also: row.also } : {}),
    ...(row.reaction ? { reaction: row.reaction } : {}),
    ...(row.does ? { does: row.does } : {}),
  };
}

/* ----------------------------------------------------------------- loaders */

/** THE FIELD. Every inspiration the acting profile owns, oldest first — the
    order the field lays them down in, so the sort never moves after paint. */
/**
 * The server caps `limit` at 200 and parses the query `.strict()`, so asking
 * for more is not clamped — it is a 400. This asked for 500, which means the
 * field has never loaded for a signed-in account: every real session got
 * "Waka could not be poured" while the walls, groups and profiles beside it
 * resolved fine. It only ever worked in the dev fixture, which does not go
 * through this call at all.
 *
 * 200 is the ceiling for one page. The old single-page loader threw the
 * cursor away, so a field past 200 memories was silently short — the reason
 * this function now pages (below).
 */
const FIELD_PAGE = 200;

/**
 * A ceiling on the ceiling. Following the cursor forever would let one very
 * old account stall the world's first paint, so the walk stops here and the
 * field is honestly short rather than slow. Ten pages is two thousand
 * memories, which is far past what the ground lays out legibly anyway.
 */
const FIELD_MAX_PAGES = 10;

/**
 * THE WHOLE FIELD, NOT THE FIRST PAGE OF IT.
 *
 * The server caps `limit` at 200 and parses the query `.strict()`, so asking
 * for more is a 400, not a clamp — this once asked for 500, which meant the
 * field never loaded for a signed-in account at all. Fixed to 200, which
 * loaded but silently stopped there: a person with three hundred memories saw
 * two hundred of them and was told nothing, which is the worse bug of the two
 * because it looks like it worked.
 *
 * So it follows the cursor. Sequential rather than parallel because each page
 * is defined by the one before it, and the first page is what the world needs
 * to paint — the rest arrive behind it.
 */
export interface FieldLoad {
  nextCursor?: string;
  categories?: string[];
  /** What arrived, oldest first — the order the ground lays them down in. */
  inspirations: Inspiration[];
  /**
   * How many the archive holds. Equal to `inspirations.length` on every
   * archive smaller than the ceiling, which is every archive for a long time.
   */
  total: number;
  /**
   * The walk stopped before the archive did. The one fact the world had no
   * way of knowing until the server started serving a total — and without it
   * the count under the door was the length of what had arrived, printed as
   * though it were the size of the archive.
   */
  short: boolean;
}

/**
 * The remainder: how many the archive holds that the walk never reached.
 * Zero for every archive under the ceiling, which is nearly every archive.
 */
export function beyondOf(field: FieldLoad): number {
  return Math.max(0, field.total - field.inspirations.length);
}

export async function loadInspirations(profile?:string,options?:{scope?:ProfileStorageScope;signal?:AbortSignal;onFirstPage?:(field:FieldLoad)=>void;page?:{limit:number;cursor?:string}}):Promise<FieldLoad>{
  if(options?.page){
    const pageOptions=options.page,ask=()=>fetchInspirationPage({profile,...pageOptions,includeCategories:!pageOptions.cursor},options.signal);
    /* Home's own first page may already be on its way (`lib/home-ahead.ts`). */
    const page=await (options.scope&&!profile&&!pageOptions.cursor&&pageOptions.limit===HOME_FIRST_PAGE?takeAhead('inspirations',options.scope.profileId,ask):ask());
    options.signal?.throwIfAborted();
    const total=Math.max(page.total??0,page.inspirations.length);
    const field={inspirations:page.inspirations.map(toInspiration).reverse(),total,short:total>page.inspirations.length,nextCursor:page.nextCursor,categories:page.categories};
    if(!options.signal?.aborted)options.onFirstPage?.(field);
    return field;
  }
  if(!options?.scope)return (await loadInspirationPages(profile,options?.signal,options?.onFirstPage)).data;
  const target=profile??options.scope.profileId;
  return readInspirationSnapshot({scope:options.scope,profileId:target,signal:options.signal,
    validate:async signal=>{
      try{return (await fetchInspirationSnapshot(target,signal)).fingerprint;}
      catch(error){
        // A rolling-back API may not have the additive snapshot endpoint.
        // A fresh canonical list still authorizes the target; never reuse
        // the remembered data after a failed metadata check.
        if(error instanceof ApiError&&(error.status===400||error.status===404))return null;
        throw error;
      }
    },
    load:signal=>loadInspirationPages(target,signal,options.onFirstPage),
  });
}

async function loadInspirationPages(profile?:string,signal?:AbortSignal,onFirstPage?:(field:FieldLoad)=>void):Promise<{data:FieldLoad;fingerprint:string|null}>{
  const out: Inspiration[] = [];
  const identities:Array<{id:string;materialRevision?:string}>=[];
  let cursor: string | undefined;
  let reported: number | undefined;
  for (let page = 0; page < FIELD_MAX_PAGES; page++) {
    const pageOptions={limit:FIELD_PAGE,profile,cursor};
    const got=await (signal?fetchInspirationPage(pageOptions,signal):fetchInspirationPage(pageOptions));
    out.push(...got.inspirations.map(toInspiration));
    identities.push(...got.inspirations.map(row=>({id:row.id,materialRevision:row.materialRevision})));
    if (typeof got.total === "number") reported = got.total;
    if(page===0&&!signal?.aborted)onFirstPage?.({inspirations:[...out].sort((a,b)=>a.capturedMs-b.capturedMs),total:Math.max(reported??0,out.length),short:Boolean(got.nextCursor)&&out.length<(reported??Infinity)});
    if (!got.nextCursor || got.inspirations.length === 0) break;
    cursor = got.nextCursor;
  }
  /* `max` holds the invariant the door depends on — "N of M" with M below N
     is worse than no sentence at all — across a server too old to report a
     total, and across a capture or an erasure landing mid-walk. */
  const total = Math.max(reported ?? 0, out.length);
  const data={
    inspirations: out.sort((a, b) => a.capturedMs - b.capturedMs),
    total,
    short: total > out.length,
  };
  return {data,fingerprint:profile?await inspirationSnapshotFingerprint(profile,total,identities):null};
}

/** THE SKY. Patterns, brightest-first is decided by the sky's own layout;
    here they arrive as the server ranked them. Retired ones are included —
    nothing that exists pops out of existence, it sinks. */
export async function loadSignals(profile?: string,includeInspirationIds=false,/** Home, for whom these may already be on their way. */ home?: string): Promise<Signal[]> {
  const ask = () => fetchSignals({ limit: HOME_PATTERNS, profile,...(includeInspirationIds?{includeInspirationIds:true}:{}) });
  const rows = await (home && includeInspirationIds ? takeAhead('patterns', home, ask) : ask());
  return rows.map(toSignal);
}

/** HEADQUARTERS. Null is a real state, not an error: a profile with nothing
    synthesized yet has nothing to stand on, and the layout says so in words. */
export async function loadTopOfMind(profile?: string, signal?: AbortSignal): Promise<TopOfMind | null> {
  const row = await takeAhead('reading', profile, () => fetchTopOfMind({ profile, stands: standingId(profile) }, signal));
  signal?.throwIfAborted();
  return row ? toTopOfMind(row) : null;
}

function toTopOfMind(row: ApiTopOfMind): TopOfMind {
  return {
    id: row.id,
    version: row.version,
    reason: row.reason,
    createdMs: ms(row.createdAt),
    entries: (row.entries ?? []).map(toEntry).filter((e) => !e.dismissed),
    supportChanged: row.supportChanged === true,
    generationRevision: row.generationRevision,
    profileId: row.profileId,
    lineReports: row.lineReports === true,
    ...(row.questionReports ? { questionReports: true, asked: row.asked ?? null } : {}),
    ...(row.felt ? { felt: row.felt } : {}),
    ...(row.allReadReports === true ? { allReadReports: true } : {}),
  };
}

export async function loadTopOfMindVersion(id: string, profile?: string, signal?: AbortSignal): Promise<TopOfMind> {
  return toTopOfMind(await fetchTopOfMindVersion(id, { profile }, signal));
}

/** One memory opened: the words in full, what was attached, and what the
    person said back. Enrichment comes through labelled, never as their words. */
export async function loadInspiration(id: string, profile?: string, signal?: AbortSignal): Promise<InspirationDetail> {
  const row = await fetchInspiration(id, { profile }, signal);
  if (row.id !== id || (profile && row.profileId !== profile)) throw new Error('Unexpected inspiration scope');
  return toInspirationDetail(row);
}

export function toAttachmentSummary(a: ApiAttachment): ApiAttachmentSummary {
  return {
    id: a.id,
    type: a.type,
    label: a.name ?? (a.type === 'audio' ? 'Recording' : a.type === 'image' ? 'Photo' : a.url),
    /* The two words above are English whatever the reader reads. They
       stay as the stand-in for code that wants some string; the screen
       asks `shownAttachmentLabel`, which says 사진 / 녹음 to a Korean
       reader (audit NOTE, 2026-12-27). */
    ...(!a.name && (a.type === 'audio' || a.type === 'image') ? { unnamed: true } : {}),
    ...(a.type === 'link' ? { url: a.url } : {}),
    ...(a.type === 'image' && a.enrichment?.words ? { words: a.enrichment.words } : {}),
    ...(a.enrichment?.image?.width && a.enrichment.image.height ? { size: { width: a.enrichment.image.width, height: a.enrichment.image.height } } : {}),
  };
}

export function toInspirationDetail(row: Awaited<ReturnType<typeof fetchInspiration>>): InspirationDetail {
  return {
    id: row.id,
    preview: inspirationPreview(row.text, row.attachments.map(item => ({type:item.type,label:item.name || item.enrichment?.link?.title || item.url}))),
    isPublic: row.visibility === "public",
    text: row.text,
    kind: row.kind,
    source: row.source,
    category: row.category ?? null,
    capturedMs: ms(row.createdAt),
    updatedMs: ms(row.updatedAt) || ms(row.createdAt),
    attachments: (row.attachments ?? []).map(toAttachmentSummary),
    reflectionCount: (row.reflections ?? []).filter((r) => !r.skipped && r.answer).length,
    conversationOrigin:row.conversationOrigin??null,
    ...(row.fromProgram ? { fromProgram: row.fromProgram } : {}),
    reflections: (row.reflections ?? []).map((r) => ({
      id: r.id,
      question: r.question,
      answer: r.answer,
      skipped: r.skipped,
      createdMs: ms(r.createdAt),
    })),
    enrichment: (row.attachments ?? [])
      .filter((a) => a.enrichment?.status === "ready" && a.enrichment.text)
      .map((a) => ({
        attachmentId: a.id,
        kind: a.enrichment.kind,
        text: a.enrichment.text as string,
      })),
  };
}


/** One signal opened: the same statement, plus what it rests on. */
export async function loadSignal(id: string,signal?:AbortSignal): Promise<SignalDetail> {
  const row = await (signal?fetchSignal(id,signal):fetchSignal(id));
  return { ...toSignal(row), evidence: (row.evidence ?? []).map((e) => toEvidence(row.id, e)), reviewEvidence: row.reviewEvidence ?? [] };
}

/* ------------------------------------------------- aliveness: NOT HERE, and
 *                                                    why it must not come back
 *
 * THERE WAS AN `aliveness(c, now)` IN THIS FILE AND IT WAS A SECOND SCORING
 * MODEL. It carried five re-typed literals — 7, 0.25, 2, 0.15, 0.1 — which
 * are `FIELD_DECAY_HALF_LIFE_DAYS`, `FIELD_REFLECTION_WEIGHT`,
 * `FIELD_REFLECTION_SATURATION`, `FIELD_FLOOR_CITED` and
 * `FIELD_FLOOR_IN_GROUP` spelled out again, plus `86_400_000` where
 * `lib/num.ts` exports `DAY_MS`. Nothing imported it. The light every person
 * actually sees comes from `colorBall` in `space/inspiration/field.ts`, which
 * reads those constants from `lib/aliveness.ts`.
 *
 * `lib/aliveness.ts` was written to end precisely this, in its own words:
 * "What is not acceptable is the previous state: the same idea carrying two
 * different numbers, in two places, with nothing connecting them." This file
 * WAS that previous state, still standing — under the product's most
 * load-bearing name, in the module every page imports, with a doc comment
 * presenting itself as canonical. The two copies had already drifted:
 * `lib/aliveness.ts` grades a memory's carry and lets attention survive the
 * decay it is supposed to resist; the copy here multiplied attention BY the
 * decay and knew nothing about carry.
 *
 * THE REJECTED ALTERNATIVE was to keep the name and have it call the real
 * thing — import the constants, or re-export `carryOf`. That buys a second
 * entry point into one formula, which is how this started: `data.ts` is the
 * fetch-and-shape layer, and brightness is a render concern that belongs with
 * the renderer that spends it. Anyone needing aliveness outside the field
 * should import from `lib/aliveness.ts` and say so there, where the argument
 * for every number is written down and `generation-doc.test.ts` holds the
 * document to the code.
 *
 * It survived audits because `reachable.test.ts` matched symbol names against
 * raw file text, and `field.ts`'s `from "../../lib/aliveness"` made the word
 * `aliveness` look like a caller. That gate now blanks comments and module
 * paths; see its `PRIVATE_ENOUGH` note.
 */

/**
 * ONE PIECE OF EVIDENCE, AS THE WORLD SHOWS IT — with who it came from.
 *
 * Shared by the sky (a signal's orbit) and by headquarters (what a proposal
 * rests on), which is why it lives here rather than in either: two modules
 * needing one shape is exactly what this layer is for, and putting it in
 * either would make the other import it.
 */
/* `EvidenceRef` WENT WITH `Proposal` (2026-10-15), its only user. Its
   tombstone named the same imaginary blocker — that `canvas/simulation.ts`
   reads it and may not be edited from here. Simulation never referenced it. */
