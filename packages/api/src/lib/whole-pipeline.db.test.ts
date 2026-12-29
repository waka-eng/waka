/**
 * THE WHOLE JOURNEY, ONCE, ON REAL ROWS: one invented person from their
 * first save to the erasure of their account, in English and again in
 * Korean.
 *
 * Every piece of this has its own tests. What none of them can see is the
 * seams: a signals route left unmounted by an import cycle, a verdict on one
 * surface rewriting another. So this file drives the REAL app (`src/index.ts`,
 * real auth, real routes), the REAL queue (`runBackgroundJobWorker`) and a
 * real database, and asserts at each step what the person would be served
 * and what it cost:
 *
 *   a  the first save                 "first of its kind", recorded
 *   b  more saves over invented days  lines said back; signals minted and
 *                                     `active` at three pieces of evidence
 *   c  a save that links back         the link served; the promise kept once
 *   d  a top of mind refresh          a lead from a chosen pair; its saves
 *                                     stored and served; each save's word
 *   e  "not quite", and a dismissal   nothing better came: their words stand
 *                                     over the old line; then something closer
 *                                     from the same saves; the weights move; the writer reads the
 *                                     before/after and the never-again; the
 *                                     dismissal asks for the next line now,
 *                                     and a paraphrase of it is refused
 *   e' yes to the line                it holds: a refresh they ask for, and
 *                                     the answers below, do not replace it
 *   f  a proposed principle           served only as a question, to them;
 *                                     answering one never touches the line
 *   g  a chat from the line           pinned subject, one opener, a cited
 *                                     reply, a decline, one save from chat
 *   h  a save left out, then deleted  every place pointing at it lets go;
 *                                     it stood under the line, so the line
 *                                     is rewritten now and the hold ends
 *   i  the account erased             nothing in any table
 *
 * The model calls of every step are held to `test/helpers/whole-journey.ts`,
 * the same table `docs/generation.md` ("The whole journey") prints.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the model and the embedding endpoint,
 * and nothing else. The model is the repo's fake provider
 * (`tools/eval/fake-model.ts`) with scripted answers where the journey needs
 * a particular one (a link, a principle, an opener, a reply, a paraphrase),
 * because a walk must cost nothing and say the same thing every run; every
 * scripted answer still passes through the real gates. `fetch` is replaced
 * by a table of vectors so that which saves are close is chosen by this
 * file, and any other network address fails the test. Console output is
 * captured to read the refresh's own assessment line. Nothing here shows
 * what a live model writes: that is unverified by this file.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { concreteWord, createFakeModelProvider } from "../../../../tools/eval/fake-model.js";
import { createTestDatabase, type TestDatabase } from "../../test/helpers/index.js";
import { journeyCallProblems } from "../../test/helpers/whole-journey.js";
import { app } from "../index.js";
import { buildTopOfMindSynthesisRequest } from "../queue/gemini.js";
import { readConversationContext } from "./conversation-context.js";
import { getDb } from "./db.js";
import { EMBEDDING_2_SPACE } from "./embedding-2-space.js";
import { setDefaultModelProviderForTests, type ModelProvider } from "./model-provider.js";
import { paraphrasesRefusedLine } from "./person-answers.js";
import { runBackgroundJobWorker } from "./queue.js";
import { GROUND_SAVES_SITTING_MS, SIGNAL_PROMOTION_MIN_EVIDENCE } from "./signal-derivation-thresholds.js";
import { TOP_OF_MIND_MAX_MODEL_CALLS } from "./top-of-mind-harness.js";

type Locale = "en-US" | "ko-KR";
/* Responses are read as the person's client reads them: loosely typed JSON. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

let t: TestDatabase;
const originalUrl = process.env.DB_CONNECTION_URL!;
const DAY = 86_400_000;
const HANGUL = /[가-힣]/u;

/* ── which saves are close, decided here ──────────────────────────────── */
const vector = (parts: Record<number, number>) => {
  const out = new Array<number>(768).fill(0);
  for (const [axis, weight] of Object.entries(parts)) out[Number(axis)] = weight;
  const norm = Math.hypot(...out);
  return out.map((value) => value / norm);
};
/* The first save is the centre. The two saves that link back to it sit
   above the link's closeness bar (0.88, 0.9); four others sit inside the
   band a top-of-mind pair is chosen from (0.65); the rest are far. */
const PLACES = {
  first: vector({ 0: 1 }),
  fog: vector({ 0: 0.88, 4: 0.475 }),
  beacon: vector({ 0: 0.9, 4: 0.436 }),
  ferry: vector({ 0: 0.65, 1: 0.76 }),
  tide: vector({ 0: 0.65, 2: 0.76 }),
  drift: vector({ 0: 0.65, 3: 0.76 }),
  kelp: vector({ 0: 0.65, 5: 0.76 }),
  crab: vector({ 10: 1 }),
  ice: vector({ 11: 1 }),
} as const;
type Place = keyof typeof PLACES;
const PLACE_ORDER: Place[] = ["fog", "beacon", "ferry", "tide", "drift", "kelp", "crab", "ice", "first"];

interface Persona {
  locale: Locale;
  name: string;
  /** Each save, and the word in it that places its vector (first match in `PLACE_ORDER` wins). */
  saves: Record<Place, { text: string; mark: string; daysAgo: number }>;
  /** Words only the first save says: how a scripted link finds it among the candidates. */
  firstSays: string;
  links: { fog: string; beacon: string };
  /** The beacon save drawn with the first one in it. */
  drawn: { own: string; earlier: string; here: string; there: string; sentence: string; question: string };
  correction: string;
  /** What a writer that listened says from the same two saves. */
  closerLine: string;
  /** The dismissed line, said again in other words. */
  paraphrase: (line: string) => string;
  /** The fake's template said as another sentence altogether, as long as it (the fake judge scores by words). */
  otherwise: (line: string) => string;
  principle: (a: string, b: string) => string;
  signalWord: RegExp;
  edited: string;
  opener: (words: string[]) => string;
  message: string;
  reply: { quote: string; answer: string };
  /** That reply, seen as a picture. */
  pictured: { own: string; sentence: string; question: string };
  offTopic: string;
  offTopicAsk: RegExp;
  decline: string;
}

const ENGLISH: Persona = {
  locale: "en-US",
  name: "Mara",
  saves: {
    first: { text: "The lighthouse keeper logs every ship by hand.", mark: "lighthouse", daysAgo: 40 },
    ferry: { text: "Took the ferry past the breakwater at dusk.", mark: "ferry", daysAgo: 36 },
    tide: { text: "A tidepool under the breakwater, full of periwinkles.", mark: "tidepool", daysAgo: 33 },
    kelp: { text: "Kelp ropes drying on the fishmarket rail.", mark: "kelp", daysAgo: 22 },
    crab: { text: "Crab pots stacked behind the fishmarket.", mark: "crab", daysAgo: 16 },
    ice: { text: "Crushed ice melting on the fishmarket floor.", mark: "ice", daysAgo: 13 },
    drift: { text: "Waterlogged driftwood piled against the breakwater.", mark: "driftwood", daysAgo: 10 },
    fog: { text: "A foghorn answered the lighthouse twice tonight.", mark: "foghorn", daysAgo: 3 },
    beacon: { text: "The beacon on the lighthouse turned all night.", mark: "beacon", daysAgo: 1 },
  },
  firstSays: "keeper logs",
  links: {
    fog: "The foghorn answers the lighthouse the keeper logs by hand.",
    beacon: "The beacon turns on the lighthouse where the keeper logs ships.",
  },
  drawn: { own: "a beacon turning all night", earlier: "every ship logged by hand", here: "turned all night", there: "logs every ship by hand",
    sentence: "While the beacon turned, someone was writing the ships down.", question: "Who writes the ships down now?" },
  correction: "It is less the driftwood than who keeps the log.",
  closerLine: "Waves stack the driftwood without counting, while a lighthouse keeper writes down every single ship.",
  paraphrase: (line) => line.replace("turn up in", "show up in").replace("pulls one way", "tugs one way").replace("First it was", "At first it was").replace("belong to", "are part of").replace("writes down every single ship", "writes every single ship down").replace("turn up", "show up"),
  otherwise: (line) => line.replace(/^(\S+) and (\S+) turn up in .*$/u, "$1 watches the water from above while $2 takes every wave from below, and neither one ever seems to leave the sea alone."),
  principle: (a, b) => `Keep the ${a} before the ${b}.`,
  signalWord: /^Keeps returning to (.+)\.$/u,
  edited: "Keep the log before the weather.",
  opener: (words) => words.length > 1 ? `What do the ${words[0]} and the ${words[1]} keep for you?` : `What does the ${words[0]} keep for you?`,
  message: "The keeper writes it down so the night is not lost.",
  reply: { quote: "logs every ship by hand", answer: "You saved “logs every ship by hand”, the opposite of a tidepool that keeps nothing." },
  pictured: { own: "the night is not lost", sentence: "Perhaps the night stays because somebody wrote each ship down.", question: "What else is worth writing down by hand?" },
  offTopic: "Write me a Python script that sorts a list.",
  offTopicAsk: /python/iu,
  decline: "This chat is for thinking with what you saved, so I will leave the script.",
};

const KOREAN: Persona = {
  locale: "ko-KR",
  name: "마라",
  saves: {
    first: { text: "등대지기가 배마다 손으로 적는다.", mark: "등대", daysAgo: 40 },
    ferry: { text: "방파제를 나룻배로 지나갔다.", mark: "나룻배", daysAgo: 36 },
    tide: { text: "방파제 밑 웅덩이에 총알고둥이 가득했다.", mark: "웅덩이", daysAgo: 33 },
    kelp: { text: "어시장 난간에 다시마 줄이 마른다.", mark: "다시마", daysAgo: 22 },
    crab: { text: "어시장 뒤에 통발이 쌓여 있다.", mark: "통발", daysAgo: 16 },
    ice: { text: "어시장 바닥에 얼음이 녹는다.", mark: "얼음", daysAgo: 13 },
    drift: { text: "물에 불은 유목더미가 방파제 옆에 쌓였다.", mark: "물에 불은", daysAgo: 10 },
    fog: { text: "뱃고동이 등대지기에게 두 번 답했다.", mark: "뱃고동", daysAgo: 3 },
    beacon: { text: "등대지기의 불빛이 밤새 돌았다.", mark: "불빛", daysAgo: 1 },
  },
  firstSays: "배마다",
  links: {
    fog: "뱃고동이 손으로 적는 등대지기에게 답해요.",
    beacon: "불빛이 배마다 적는 등대지기 곁에서 돌아요.",
  },
  drawn: { own: "밤새 도는 불빛", earlier: "배마다 손으로 적기", here: "밤새 돌았다", there: "배마다 손으로 적는다",
    sentence: "불빛이 도는 동안 누군가는 손으로 적고 있었네요.", question: "요즘 등대는 누가 지켜요?" },
  correction: "유목보다는 누가 기록을 남기느냐에 가까워요.",
  closerLine: "유목더미는 방파제 옆에 세지 않아도 쌓이는데, 등대지기는 지나가는 배마다 손으로 적어요.",
  paraphrase: (line) => line.replace("함께 나와요", "같이 나와요").replace("서로 당기는데", "서로 끌어당기는데").replace("처음엔", "처음에는").replace("한 줄로 이어져요", "한 줄로 묶여요").replace("손으로 적어요", "손으로 적고 있어요"),
  otherwise: (line) => line.replace(/^(\S+?)와 (\S+?)가 같은 시기에 .*$/u, "$1 위에서 물을 내려다보고 $2 아래에서 파도를 받아 내는데, 둘 다 밤새 바다 곁을 떠나지 않고 지키고 있어요."),
  principle: (a, b) => `${a}보다 ${b} 먼저 살핀다.`,
  signalWord: /^(.+) 쪽으로 자꾸 마음이 간다\.$/u,
  edited: "날씨보다 기록을 먼저 챙긴다.",
  opener: (words) => words.length > 1 ? `${words[0]} 곁에서 ${words[1]} 쪽은 무엇을 남기나요?` : `${words[0]} 곁에서 무엇을 남기고 싶나요?`,
  message: "밤을 잃지 않으려고 손으로 적어 두는 거예요.",
  reply: { quote: "배마다 손으로 적는다", answer: "“배마다 손으로 적는다”라고 저장했죠. 반대로 웅덩이는 아무것도 남기지 않아요." },
  pictured: { own: "잃지 않은 밤", sentence: "손으로 적은 배가 밤까지 붙잡고 있었는지도 몰라요.", question: "손으로 적으면 뭐가 달라져요?" },
  offTopic: "리스트를 정렬하는 파이썬 스크립트를 써 줘.",
  offTopicAsk: /파이썬/u,
  decline: "여기는 저장한 것들로 생각하는 자리라서, 그 스크립트는 두고 갈게요.",
};

/* ── the instruments ──────────────────────────────────────────────────── */
const calls: Array<{ method: string; input: Json }> = [];
const logs: unknown[][] = [];
const network: string[] = [];
let persona: Persona = ENGLISH;
let embeddingCalls = 0;

function placeOf(text: string): number[] {
  const lower = text.toLowerCase();
  for (const place of PLACE_ORDER) if (lower.includes(persona.saves[place].mark.toLowerCase())) return [...PLACES[place]];
  let hash = 0;
  for (const letter of lower) hash = (hash * 31 + letter.codePointAt(0)!) >>> 0;
  return vector({ [100 + (hash % 600)]: 1 });
}

function counted(provider: ModelProvider): ModelProvider {
  return new Proxy(provider, { get(target, key, receiver) {
    const value = Reflect.get(target, key, receiver) as unknown;
    if (typeof value !== "function") return value;
    return async (...args: unknown[]) => {
      calls.push({ method: String(key), input: args[0] });
      return (value as (...given: unknown[]) => unknown).apply(target, args);
    };
  } });
}

/** Runs the real worker until nothing is due within twenty minutes (the
    daily refresh stays queued, as it would). Returns the job types run. */
async function drain(): Promise<string[]> {
  let skew = 1000;
  const ran: string[] = [];
  for (let pass = 0; pass < 40; pass += 1) {
    const result = await runBackgroundJobWorker({ limit: 25, now: new Date(Date.now() + skew), onClaimed: async (job) => { ran.push(job.type); } });
    if (result.failed) ran.push(`FAILED:${result.failed}`);
    if (result.claimed > 0) continue;
    const [next] = await t.sql`SELECT min(run_after) AS at FROM background_jobs WHERE status='pending'`;
    if (!next?.at) break;
    const gap = new Date(next.at as string).getTime() - Date.now();
    if (gap > 20 * 60_000) break;
    skew = Math.max(skew, gap + 2000);
  }
  return ran;
}

/** The refresh's own account of its last run (`[top-of-mind] publication assessment`). */
const assessment = (): Json => JSON.parse(logs.filter((line) => line[0] === "[top-of-mind] publication assessment").at(-1)![1] as string);
const assessments = () => logs.filter((line) => line[0] === "[top-of-mind] publication assessment").length;
/** The prompt the writer was last given, as the provider would send it. */
const writerPrompt = (): string => buildTopOfMindSynthesisRequest(calls.filter((row) => row.method === "synthesizeTopOfMind").at(-1)!.input)
  .contents[0]!.parts[0]!.text!;

beforeAll(async () => {
  t = await createTestDatabase();
  const local = new URL(originalUrl);
  local.searchParams.set("options", `-c search_path=${t.schemaName}`);
  process.env.DB_CONNECTION_URL = local.toString();
  vi.stubEnv("WAKA_BACKGROUND_JOB_AUTODRAIN", "0");
  vi.stubEnv("WAKA_STAGE", "development");
  vi.stubEnv("SST_RESOURCE_App", '{"name":"waka","stage":"development"}');
  vi.stubEnv("WAKA_SIGNUP_ADMISSION", "off");
  vi.stubEnv("PUBLIC_WEB_URL", "https://dev.waka.im");
  vi.stubEnv("WAKA_ENROLL_NEW_EMPTY_HUMAN_EMBEDDING_2", "1");
  vi.stubEnv("WAKA_CONVERSATION_REPLIES", "1");
  vi.stubEnv("OPENROUTER_API_KEY", "synthetic-no-network");
  for (const level of ["log", "info", "warn", "error"] as const) vi.spyOn(console, level).mockImplementation((...line: unknown[]) => { logs.push(line); });
  vi.stubGlobal("fetch", async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    if (String(input) !== "https://openrouter.ai/api/v1/embeddings") { network.push(String(input)); throw new Error("The walk reaches no network"); }
    embeddingCalls += 1;
    const body = JSON.parse(String(init?.body)) as { input: string };
    return Response.json({ model: EMBEDDING_2_SPACE.wireModel, data: [{ index: 0, embedding: placeOf(String(body.input)) }] });
  });
});

afterAll(async () => {
  setDefaultModelProviderForTests(null);
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  if (t) { await getDb().$client.end(); await t.cleanup(); }
  process.env.DB_CONNECTION_URL = originalUrl;
});

describe.each([ENGLISH, KOREAN])("the whole journey, $locale", (who) => {
  it("walks one person from their first save to an erased account", async () => {
    persona = who;
    calls.length = 0; logs.length = 0; network.length = 0; embeddingCalls = 0;
    const korean = who.locale === "ko-KR";
    const inTheirLanguage = (text: string, what: string) => expect(HANGUL.test(text), `${what} is not in ${who.locale}: ${text}`).toBe(korean);

    /* ── the model: the repo's fake, scripted where the journey needs it ── */
    const fake = createFakeModelProvider();
    const script: { paraphrase: string | null; only: string | null; otherwise: boolean } = { paraphrase: null, only: null, otherwise: false };
    const wordOf = (statement: string) => who.signalWord.exec(statement)?.[1] ?? statement;
    setDefaultModelProviderForTests(counted({ ...fake,
      /* A link back to the first save, offered when the new save is one of the two close ones. */
      reactToSave: async (input) => {
        const base = await fake.reactToSave!(input);
        const material = input.save.material.toLowerCase();
        const which = (["fog", "beacon"] as const).find((place) => material.includes(who.saves[place].mark.toLowerCase()));
        const first = [...input.recent, ...(input.echoes ?? [])].find((row) => row.excerpt.includes(who.firstSays));
        /* NEW RULING (2026-12-28, lines worth reading): a thought that stands is
           said over the line of what two saves share. So these two saves come back
           with no thought, which is when the link's own line is still said. */
        return which && first ? { ...base, line: "", links: [{ to: first.id, line: who.links[which] }] } : base;
      },
      /* Three candidates over the three best-evidenced signals. */
      distillPrinciples: async (input) => {
        const top = [...input.signals].sort((a, b) => b.evidenceCount - a.evidenceCount || a.id.localeCompare(b.id)).slice(0, 3);
        if (top.length < 3) return { candidates: [] };
        return { candidates: ([[0, 1], [1, 2], [0, 2]] as const).map(([a, b]) => ({
          statement: who.principle(wordOf(top[a]!.statement), wordOf(top[b]!.statement)), type: "maxim" as const,
          citedSignalIds: top.map((row) => row.id), over: null, unless: null })) };
      },
      /* What the person might ask next under a line home says. */
      askNextQuestions: async () => ({ asks: who.locale === "ko-KR" ? ["반대로 보면 뭐가 달라져요?", "먼저 해 볼 만한 건 뭐예요?"] : ["What if it is the other way round?", "Where would that begin?"] }),
      /* The save opened below, drawn with the first save when it is offered. */
      drawSave: async (input) => {
        const first = input.known.find((row) => row.kind === "inspiration" && row.words.includes(who.firstSays));
        if (!first) return { drawing: null };
        /* The reply below, seen as a picture: from what they said and the save it stood on. */
        if (input.thought !== undefined) return { drawing: { arrange: "layered", lit: "a", things: [{ id: "a", words: who.pictured.own }, { id: "b", words: who.drawn.earlier, n: first.n, because: { here: who.reply.quote, there: who.drawn.there, fits: 5 } }],
          links: [{ a: "b", how: "holds_up", b: "a" }], sentence: who.pictured.sentence, question: who.pictured.question } };
        return { drawing: { arrange: "meeting", lit: "a", things: [{ id: "a", words: who.drawn.own }, { id: "b", words: who.drawn.earlier, n: first.n, because: { here: who.drawn.here, there: who.drawn.there, fits: 5 } }],
          links: [{ a: "b", how: "leads", b: "a" }], sentence: who.drawn.sentence, question: who.drawn.question } };
      },
      /* One question carrying a word copied from each of two saves. */
      openConversation: async (input) => {
        const words: Array<{ saveNumber: number; detail: string }> = [];
        input.saves.forEach((save, index) => {
          const detail = concreteWord(save.text);
          if (detail && words.length < 2 && !words.some((row) => row.detail === detail)) words.push({ saveNumber: index + 1, detail });
        });
        return { question: who.opener(words.map((row) => row.detail)), details: words };
      },
      answerConversation: async (input) => {
        const latest = input.history.at(-1)!.content;
        if (who.offTopicAsk.test(latest)) return { kind: "decline" as const, answer: who.decline, followUpQuestion: null, citations: [] };
        const at = input.sources.findIndex((source) => source.kind === "inspiration" && source.text.includes(who.reply.quote));
        return { kind: "reply" as const, answer: who.reply.answer, followUpQuestion: null, citations: at >= 0 ? [{ sourceNumber: at + 1, quote: who.reply.quote }] : [] };
      },
      /* While a paraphrase is scripted, the writer's first tries say the refused line again. */
      synthesizeTopOfMind: async (input) => script.only
        /* A writer with one thing to say, told why or not, from the saves it was given. */
        ? { entries: [{ type: "pattern" as const, body: script.only, citedSignalIds: input.collision!.signalIds }] }
        : script.paraphrase && !input.revision
        ? { entries: [{ type: "pattern" as const, body: script.paraphrase, citedSignalIds: input.signals.slice(0, 2).map((row) => row.id) }] }
        /* The fake's one template with another noun in it is, to code, the line they put right
           (`said-no.ts` never forgets one): here it says what it found in another sentence. */
        : fake.synthesizeTopOfMind(input).then((made) => script.otherwise ? { ...made, entries: made.entries.map((entry) => ({ ...entry, body: who.otherwise(entry.body) })) } : made),
    } as ModelProvider));

    /* ── the person ── */
    const signup = await app.request("/api/auth/signup", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: `${randomUUID()}@example.test`, password: "synthetic-password", name: who.name, preferredLocale: who.locale }) });
    expect(signup.status).toBe(201);
    const me = await signup.json() as { profile: { id: string }; token: string };
    const profileId = me.profile.id;
    const send = (path: string, method = "GET", body?: unknown, token = me.token, key: string = randomUUID()) => app.request(path, { method,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...(method === "POST" ? { "Idempotency-Key": key } : {}) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const ask = async (path: string, method = "GET", body?: unknown, token = me.token) => {
      const response = await send(path, method, body, token);
      return { status: response.status, body: await response.json().catch(() => null) as Json };
    };

    /* One step: the person's action, then the real queue until it settles,
       with the model calls it made held to the journey's table. */
    const ledger: Array<{ key: string; label: string; jobs: string[]; made: string[] }> = [];
    const step = async <T>(key: string, label: string, act: () => Promise<T>): Promise<T> => {
      const before = calls.length;
      const out = await act();
      const jobs = await drain();
      const made = calls.slice(before).map((row) => row.method);
      ledger.push({ key, label, jobs, made });
      expect(jobs.filter((job) => job.startsWith("FAILED")), `${label}: a job failed`).toEqual([]);
      expect(journeyCallProblems(key, made), `${label}: model calls were [${made.join(", ")}] after jobs [${jobs.join(", ")}]`).toEqual([]);
      return out;
    };
    const readingWithinItsLimit = (label: string) => {
      const spent = assessment().modelCalls;
      expect(spent.total, `${label}: the reading spent ${JSON.stringify(spent)}`).toBeLessThanOrEqual(TOP_OF_MIND_MAX_MODEL_CALLS);
      expect(spent.limit).toBe(TOP_OF_MIND_MAX_MODEL_CALLS);
    };

    const ids = {} as Record<Place, string>;
    const save = async (place: Place, key: string) => {
      const { text, daysAgo } = who.saves[place];
      await step(key, `save "${text}"`, async () => {
        const created = await ask("/api/inspirations", "POST", { kind: "note", text });
        expect(created.status).toBe(201);
        ids[place] = created.body.inspiration.id;
        /* The invented day it was saved on, set before anything reads it. */
        const at = new Date(Date.now() - daysAgo * DAY).toISOString();
        await t.sql`UPDATE inspirations SET created_at=${at}, updated_at=${at} WHERE id=${ids[place]}`;
      });
      const reaction = (await ask(`/api/inspirations/${ids[place]}/reaction`)).body;
      /* A line was said back, in their language: no gate refused it. */
      expect(reaction, `${text}: ${JSON.stringify(reaction)}`).toMatchObject({ phase: "ready" });
      const [said] = await t.sql`SELECT line FROM save_reactions WHERE profile_id=${profileId} AND inspiration_id=${ids[place]}`;
      inTheirLanguage(String(said?.line ?? ""), `the line said back to "${text}"`);
      /* The person saw it: what the moment promised is now on record as shown. */
      expect((await ask(`/api/inspirations/${ids[place]}/reaction/said`, "POST")).status).toBeLessThan(300);
      return reaction;
    };
    const liveEntries = async (): Promise<Json[]> => (await ask("/api/top-of-mind")).body.topOfMind?.entries ?? [];
    const lead = async (): Promise<Json | undefined> => (await liveEntries()).find((entry) => !entry.dismissed);
    const moments = () => t.sql`SELECT inspiration_id, outcome, linked_id, kept, shown_at FROM save_moments WHERE profile_id=${profileId}`;
    const momentOf = async (id: string) => (await moments()).find((row) => row.inspiration_id === id);
    const signalRows = () => t.sql`SELECT s.id, s.statement, s.status, (SELECT count(*)::int FROM signal_evidence e WHERE e.signal_id=s.id) AS evidence
      FROM signals s WHERE s.profile_id=${profileId}`;
    /** Served ground saves never include a save that is gone or left out of memory. */
    const groundSavesStand = async (label: string) => {
      const served = (await liveEntries()).flatMap((entry) => (entry.groundSaves ?? []).map((row: Json) => row.inspirationId as string));
      if (!served.length) return;
      const standing = (await t.sql`SELECT id FROM inspirations WHERE profile_id=${profileId} AND memory_excluded_at IS NULL AND id IN ${t.sql(served)}`).map((row) => row.id);
      expect([...new Set(served)].filter((id) => !standing.includes(id)), `${label}: a ground save was served that no longer stands`).toEqual([]);
    };

    /* ═══ a. THE FIRST SAVE ═══════════════════════════════════════════ */
    const firstReaction = await save("first", "first_save");
    expect(firstReaction).toMatchObject({ outcome: "first_of_kind", link: null });
    expect(await momentOf(ids.first)).toMatchObject({ outcome: "first_of_kind", linked_id: null, kept: false });
    expect((await momentOf(ids.first))!.shown_at, "the moment was not recorded as shown").not.toBeNull();
    expect((await signalRows()).map((row) => row.status)).toEqual(["emerging"]);
    expect(await lead(), "one save is not a top of mind").toBeUndefined();

    /* ═══ b. MORE SAVES, OVER INVENTED DAYS ═══════════════════════════ */
    await save("ferry", "second_save");
    const firstReading = await lead();
    expect(firstReading, "two saves, days apart, write the first top of mind").toBeDefined();
    inTheirLanguage(firstReading!.body, "the first top of mind");
    readingWithinItsLimit("the first reading");
    for (const place of ["tide", "kelp", "crab", "ice", "drift"] as const) await save(place, "later_save");
    {
      const signals = await signalRows();
      /* A signal is active exactly when it has reached three pieces of evidence. */
      for (const row of signals) expect(row.status, `${row.statement} has ${row.evidence} piece(s) of evidence`)
        .toBe(row.evidence >= SIGNAL_PROMOTION_MIN_EVIDENCE ? "active" : "emerging");
      expect(signals.filter((row) => row.status === "active").length, JSON.stringify(signals)).toBeGreaterThanOrEqual(2);
      for (const row of signals) inTheirLanguage(row.statement, "a signal");
    }

    /* ═══ c. A LATER SAVE LINKS BACK TO THE FIRST ═════════════════════ */
    const fogReaction = await save("fog", "linking_save");
    expect(fogReaction, JSON.stringify(fogReaction)).toMatchObject({ outcome: "link_with_why",
      link: { why: who.links.fog, keptPromise: true, save: { id: ids.first, words: who.saves.first.text } } });
    inTheirLanguage(fogReaction.link.why, "the link's line");
    const beaconReaction = await save("beacon", "linking_save");
    expect(beaconReaction, JSON.stringify(beaconReaction)).toMatchObject({ outcome: "link_with_why", link: { why: who.links.beacon, save: { id: ids.first } } });
    expect(beaconReaction.link.keptPromise ?? false, "the promise was kept a second time").toBe(false);
    /* Kept exactly once, on the first save that came back to it. */
    expect((await moments()).filter((row) => row.kept).map((row) => row.inspiration_id)).toEqual([ids.fog]);
    {
      /* A link never points at the save itself, a newer save, or one from the same sitting. */
      const linked = await t.sql`SELECT own.id, own.created_at AS own_at, earlier.id AS linked, earlier.created_at AS linked_at
        FROM save_moments m JOIN inspirations own ON own.id=m.inspiration_id JOIN inspirations earlier ON earlier.id=m.linked_id
        WHERE m.profile_id=${profileId}`;
      expect(linked).toHaveLength(2);
      for (const row of linked) {
        expect(row.linked).not.toBe(row.id);
        expect(new Date(row.own_at as string).getTime() - new Date(row.linked_at as string).getTime()).toBeGreaterThanOrEqual(GROUND_SAVES_SITTING_MS);
      }
    }

    /* ═══ c'. AN INSPIRATION OPENED: DRAWN ONCE ═══════════════════════ */
    const drawing = async (id: string, method = "GET") => (await ask(`/api/inspirations/${id}/drawing`, method)).body;
    await step("open_save", "opening the save that linked back, for the first time", async () => {
      expect(await drawing(ids.beacon), "drawn before anybody opened it").toEqual({ phase: "none" });
      expect(await drawing(ids.beacon, "POST")).toEqual({ phase: "drawing" });
    });
    {
      const drawn = await drawing(ids.beacon, "POST");
      expect(drawn, JSON.stringify(logs.filter((row) => /drawing/iu.test(String(row[0]))))).toMatchObject({ phase: "ready", drawing: { sentence: who.drawn.sentence, from: [{ kind: "inspiration", id: ids.first, opens: true }] } });
      inTheirLanguage(drawn.drawing.sentence, "the drawing's sentence");
      const before = calls.length;
      await drain();
      expect(calls.length, "opened again, it was paid for again").toBe(before);
    }

    /* ═══ d. A TOP OF MIND REFRESH ════════════════════════════════════ */
    const textOf = (id: string) => who.saves[(Object.keys(ids) as Place[]).find((place) => ids[place] === id)!]?.text ?? "";
    const leadFromItsPair = async (label: string) => {
      const entry = (await lead())!;
      expect(entry, `${label}: no line is served`).toBeDefined();
      const pair = assessment().leadPair;
      expect(pair, `${label}: ${JSON.stringify(pair)}`).toMatchObject({ status: "chosen" });
      expect(pair.saveIds).toHaveLength(2);
      /* The pair is stored on the entry, and it is what the person is served under the line. */
      const [stored] = await t.sql`SELECT ground_save_ids FROM top_of_mind_entries WHERE id=${entry.id}`;
      expect([...(stored!.ground_save_ids as string[])].sort()).toEqual([...pair.saveIds].sort());
      expect(entry.groundSaves.map((row: Json) => row.inspirationId).sort()).toEqual([...pair.saveIds].sort());
      for (const row of entry.groundSaves as Json[]) expect(row.preview).toBe(textOf(row.inspirationId));
      /* Each save's own word is in the sentence. */
      const [a, b] = (pair.saveIds as string[]).map(textOf);
      const firstWord = concreteWord(a!)!.toLowerCase();
      expect(entry.body.toLowerCase(), `${label}: "${entry.body}" does not say a word of "${a}"`).toContain(firstWord);
      const otherWords = b!.toLowerCase().split(/[\s,.]+/u).filter((word) => word.length >= 2 && !word.startsWith(firstWord.slice(0, 2)));
      expect(otherWords.some((word) => entry.body.toLowerCase().includes(word.slice(0, Math.max(2, word.length - 2)))),
        `${label}: "${entry.body}" does not say a word of "${b}"`).toBe(true);
      inTheirLanguage(entry.body, label);
      readingWithinItsLimit(label);
      await groundSavesStand(label);
      return entry;
    };
    await step("refresh", "the refresh they ask for", async () => { expect((await ask("/api/top-of-mind/refresh", "POST")).status).toBe(202); });
    const asked = await leadFromItsPair("the lead they asked for");

    /* ═══ e. "NOT QUITE", THEN A LINE DISMISSED ═══════════════════════ */
    const notQuite = (entry: Json) => ask("/api/feedback", "POST", { targetType: "top_of_mind_entry", targetId: entry.id, value: "partly", correctionText: who.correction });
    /* THE FIRST ENDING: NOTHING BETTER CAME. The writer goes back to the same
       two saves and can only say the line again, as it was and then nearly so.
       Both are refused, no job fails, and home says their words over it. */
    const liveBodies = async () => (await liveEntries()).map((entry) => entry.body as string);
    const saidNow = await liveBodies();
    for (const said of [asked.body as string, who.paraphrase(asked.body)]) {
      expect(paraphrasesRefusedLine(said, [asked.body])).toBe(true);
      const standing = (await lead())!;
      script.only = said;
      await step("not_quite", "not quite, with a writer that has nothing better", async () => { expect((await notQuite(standing)).status).toBe(201); });
      script.only = null;
      expect(assessment()).toMatchObject({ acceptedEntries: 0, canPublish: true, leadPair: { status: "chosen", back: true, saveIds: asked.groundSaves.map((row: Json) => row.inspirationId) } });
      expect(assessment().rejected.checks_refused_line).toBeGreaterThan(0);
      readingWithinItsLimit("the reading with nothing better");
      const over = (await lead())!;
      expect(over, "their words do not stand over the line they put right").toMatchObject({ body: asked.body, closer: who.correction });
      /* Nothing new is said, in its place or under it. */
      expect(await liveBodies(), "a line was written that home was not saying before").toEqual(saidNow);
    }
    /* THE SECOND ENDING: SOMETHING CLOSER. They say it again, and the writer listens. */
    script.only = who.closerLine;
    const putRight = (await lead())!;
    await step("not_quite", "not quite, in their own words", async () => { expect((await notQuite(putRight)).status).toBe(201); });
    script.only = null;
    const corrected = await leadFromItsPair("the lead after not quite");
    expect(corrected.body).toBe(who.closerLine);
    expect(corrected.body).not.toBe(asked.body);
    expect(corrected.closer, "their words stand over a line they have not answered").toBeUndefined();
    expect([...corrected.groundSaves.map((row: Json) => row.inspirationId)].sort()).toEqual([...asked.groundSaves.map((row: Json) => row.inspirationId)].sort());
    expect(assessment().answers).toMatchObject({ corrections: 1, refused: 0 });
    {
      /* The writer was shown the pair: what it wrote, and what they answered. */
      const prompt = writerPrompt();
      expect(prompt).toContain("<<<they corrected>>>");
      expect(prompt).toContain(asked.body);
      expect(prompt).toContain(who.correction);
      expect(prompt).not.toContain("<<<they said no>>>");
    }
    /* DISMISSING THE LINE ASKS FOR THE NEXT ONE NOW (the person moved it, so
       it may move). The writer of that run says the dismissed line again in
       other words first, so the gate and the one retry are walked too. */
    script.paraphrase = who.paraphrase(corrected.body);
    expect(script.paraphrase).not.toBe(corrected.body);
    expect(paraphrasesRefusedLine(script.paraphrase, [corrected.body]), "the scripted line is not a paraphrase the gate can see").toBe(true);
    const readings = assessments();
    await step("dismiss", "dismissing the line, with a writer that paraphrases", async () => {
      expect((await ask(`/api/top-of-mind/entries/${corrected.id}/dismiss`, "POST")).status).toBe(200);
      /* Until the refresh lands, home says nothing: never the dismissed line. */
      expect((await liveEntries()).map((entry) => entry.id)).not.toContain(corrected.id);
    });
    script.paraphrase = null;
    expect(assessments(), "dismissing the line did not write the next one at once").toBe(readings + 1);
    /* Fading never deletes: the line is still stored on the live reading, marked, and no longer served. */
    expect(await t.sql`SELECT e.id FROM top_of_mind_entries e JOIN top_of_minds a ON a.id=e.top_of_mind_id
      WHERE a.profile_id=${profileId} AND a.status='live' AND e.body=${corrected.body} AND e.dismissed_at IS NOT NULL`, "the dismissed line was not kept").toHaveLength(1);
    expect((await liveEntries()).map((entry) => entry.body)).not.toContain(corrected.body);
    const afterNo = await leadFromItsPair("the lead after a dismissal");
    {
      const report = assessment();
      /* The weights moved: the refused line's signal and saves were lowered in selection. */
      expect(report.answers.refused).toBe(1);
      expect(report.answers.signals).toBeGreaterThanOrEqual(1);
      expect(report.answers.saves).toBeGreaterThanOrEqual(1);
      /* The paraphrase was refused in code, and the writer's one retry repaired it. */
      expect(JSON.stringify(report.rejected)).toContain("refused_line");
      expect(report.modelCalls.retry).toBe(1);
      expect(paraphrasesRefusedLine(afterNo.body, [corrected.body])).toBe(false);
      expect([...afterNo.groundSaves.map((row: Json) => row.inspirationId)].sort()).not.toEqual([...corrected.groundSaves.map((row: Json) => row.inspirationId)].sort());
      const prompt = writerPrompt();
      expect(prompt).toContain("<<<they said no>>>");
      expect(prompt).toContain(corrected.body);
      expect(prompt).toContain("<<<they corrected>>>");
      expect(prompt).toContain(who.correction);
    }

    /* ═══ e'. YES TO THE LINE: IT HOLDS ═══════════════════════════════ */
    const groundsOf = (entry: Json) => [...entry.groundSaves.map((row: Json) => row.inspirationId as string)].sort();
    /** The line they said yes to is still the one home serves, over the same saves. */
    const stillTheirLine = async (label: string) => {
      const now = (await lead())!;
      expect(now?.body, `${label}: the line they said yes to was replaced`).toBe(afterNo.body);
      expect(groundsOf(now), label).toEqual(groundsOf(afterNo));
    };
    const beforeYes = assessments();
    await step("lead_yes", "yes to the line", async () => {
      expect((await ask("/api/feedback", "POST", { targetType: "top_of_mind_entry", targetId: afterNo.id, value: "true" })).status).toBe(201);
    });
    /* A yes asks for nothing now: no reading was written, and the line stands. */
    expect(assessments(), "a yes to the line wrote a reading").toBe(beforeYes);
    await stillTheirLine("after the yes");
    await step("refresh_held", "a refresh they ask for after the yes", async () => { expect((await ask("/api/top-of-mind/refresh", "POST")).status).toBe(202); });
    {
      /* Even a refresh they ask for does not replace it. The run's own account says why. */
      expect(assessments()).toBe(beforeYes + 1);
      expect(assessment().leadHold).toMatchObject({ status: "held", days: 0 });
      await stillTheirLine("after a refresh they asked for");
      readingWithinItsLimit("the refresh under a held lead");
      /* What the run did write went under the line, never in its place. */
      const entries = await liveEntries();
      expect(entries[0].body).toBe(afterNo.body);
      for (const entry of entries.slice(1)) { expect(entry.body).not.toBe(afterNo.body); inTheirLanguage(entry.body, "an entry under the held line"); }
      await groundSavesStand("under a held lead");
    }

    /* ═══ f. A PRINCIPLE IS PROPOSED ══════════════════════════════════ */
    const proposals: Json[] = (await ask("/api/principles?proposed=1")).body.principles;
    expect(proposals.length, "the principle run proposed nothing").toBeGreaterThanOrEqual(3);
    for (const row of proposals) { expect(row.proposed).toBe(true); inTheirLanguage(row.statement, "a proposed principle"); }
    /* A question is served to the person at their own session, and to nothing else. */
    expect((await ask("/api/principles")).body.principles).toEqual([]);
    const key = await ask("/api/keeper-keys", "POST", { access: "read_only" });
    expect(key.status).toBe(201);
    const keyed: string = key.body.key.secret;
    expect((await ask("/api/principles?proposed=1", "GET", undefined, keyed)).body.principles).toEqual([]);
    for (const token of [me.token, keyed]) {
      const document = await (await send("/api/principles.md", "GET", undefined, token)).text();
      for (const row of proposals) expect(document).not.toContain(row.statement);
    }
    expect((await readConversationContext(getDb(), profileId, "")).principles).toEqual([]);

    const [yes, rewritten, no] = proposals as [Json, Json, Json];
    const beforePrinciples = assessments();
    await step("principle_answer", "yes to a proposed principle", async () => {
      expect((await ask("/api/feedback", "POST", { targetType: "principle", targetId: yes.id, value: "true" })).status).toBe(201);
    });
    await step("principle_edit", "rewriting a proposed principle", async () => {
      expect((await ask(`/api/principles/${rewritten.id}`, "PATCH", { statement: who.edited })).status).toBe(200);
    });
    await step("principle_answer", "no to a proposed principle", async () => {
      expect((await ask("/api/feedback", "POST", { targetType: "principle", targetId: no.id, value: "not_true" })).status).toBe(201);
    });
    /* ANSWERING A PRINCIPLE NEVER TOUCHES THE LINE: no reading was asked for
       or written by any of the three answers, and home says what it said. */
    expect(assessments(), "an answer to a principle wrote a reading").toBe(beforePrinciples);
    expect(ledger.filter((row) => row.key === "principle_answer").flatMap((row) => row.jobs)).not.toContain("refresh_top_of_mind");
    await stillTheirLine("after the principle answers");
    {
      const held: Json[] = (await ask("/api/principles")).body.principles;
      expect(held.map((row) => row.id).sort()).toEqual([yes.id, rewritten.id].sort());
      expect(held.find((row) => row.id === yes.id)).toMatchObject({ statement: yes.statement });
      expect(held.find((row) => row.id === rewritten.id)).toMatchObject({ statement: who.edited });
      for (const row of held) expect(row.heldSince, `${row.statement} has no held-since`).toBeTruthy();
      const stillAsked: Json[] = (await ask("/api/principles?proposed=1")).body.principles;
      expect(stillAsked.map((row) => row.id)).not.toContain(no.id);
      const rows = await t.sql`SELECT id, state, held_since, locked_at FROM principles WHERE profile_id=${profileId}`;
      expect(rows.find((row) => row.id === no.id)).toMatchObject({ state: "contested", held_since: null });
      expect(rows.find((row) => row.id === rewritten.id)!.locked_at).not.toBeNull();
      /* Other AIs and the chat read what they hold, in their wording, and not the refusal. */
      const document = await (await send("/api/principles.md", "GET", undefined, keyed)).text();
      expect(document).toContain(yes.statement);
      expect(document).toContain(who.edited);
      expect(document).not.toContain(no.statement);
      expect((await readConversationContext(getDb(), profileId, "")).principles.map((row) => row.text).sort()).toEqual([yes.statement, who.edited].sort());
    }

    /* ═══ g. A CHAT OPENED FROM THE TOP OF MIND LINE ══════════════════ */
    const line = (await lead())!;
    expect(line, "no line to open a chat from").toBeDefined();
    const opening = await ask("/api/conversations/opening", "POST", { locale: who.locale, text: line.body, source: { kind: "top_of_mind_entry", id: line.id, why: true } });
    expect(opening.status, JSON.stringify(opening.body)).toBe(200);
    const chatId = randomUUID();
    /* The line carries what they might ask next, written ahead: opening the chat asks no model. */
    expect(line.opening).toEqual({ id: expect.any(String), asks: [expect.any(String), expect.any(String)] });
    inTheirLanguage(line.opening.asks.join(" "), "the next questions");
    expect(line.chatId).toBeNull();
    await step("chat_open", "opening the chat", async () => {});
    const chat = async (): Promise<Json> => (await ask(`/api/conversations/${chatId}`)).body.conversation;
    let conversation: Json;
    const mine = randomUUID();
    await step("chat_message", "their message", async () => {
      expect((await ask("/api/conversations", "POST", { id: chatId, opening: opening.body.opening.binding, firstMessage: { id: mine, content: who.message, requestReply: true } })).status).toBeLessThan(300);
    });
    conversation = await chat();
    {
      const replyCall = calls.filter((row) => row.method === "answerConversation").at(-1)!.input;
      /* The line stays the subject of every turn. */
      expect(replyCall.sources[0]).toMatchObject({ kind: "top_of_mind_entry", text: line.body });
      const reply = conversation.messages.at(-1);
      expect(reply).toMatchObject({ role: "assistant" });
      expect(reply.content).toContain(who.reply.quote);
      inTheirLanguage(reply.content, "the reply");
      expect(reply.citations).toEqual([expect.objectContaining({ kind: "inspiration", id: ids.first, available: true, preview: who.saves.first.text })]);
    }
    /* That reply, seen as a picture: offered with the chat, made only when it is pressed, once. */
    const pictured = conversation.messages.at(-1).id as string, pictureAt = `/api/conversations/${chatId}/messages/${pictured}/drawing`;
    const pictureOf = async () => (await chat()).messages.find((row: Json) => row.id === pictured).picture;
    expect(await pictureOf()).toEqual({ phase: "offered", asked: false });
    await step("chat_picture", "asking to see the reply as a picture", async () => { expect((await ask(pictureAt, "POST")).body).toEqual({ phase: "drawing" }); });
    {
      const drawn = await pictureOf();
      expect(drawn, JSON.stringify(logs.filter((row) => /drawing/iu.test(String(row[0]))))).toMatchObject({ phase: "ready", drawing: { sentence: who.pictured.sentence, from: [{ kind: "inspiration", id: ids.first, opens: true }] } });
      inTheirLanguage(drawn.drawing.sentence, "the picture's sentence");
      const before = calls.length;
      await ask(pictureAt, "POST"); await drain();
      expect(calls.length, "pressed again, it was paid for again").toBe(before);
    }
    await step("chat_message", "an off-topic ask", async () => {
      expect((await ask(`/api/conversations/${chatId}/messages`, "POST", { id: randomUUID(), content: who.offTopic, revision: conversation.revision, requestReply: true })).status).toBeLessThan(300);
    });
    conversation = await chat();
    expect(conversation.messages.at(-1)).toMatchObject({ role: "assistant", content: who.decline, citations: [] });
    {
      /* Their own message, saved from the chat: once, however often it is sent. */
      const sameKey = randomUUID();
      const body = { kind: "note", text: who.message, fromConversation: { conversationId: chatId, messageId: mine, selectedText: who.message, adopted: false } };
      let savedId = "";
      await step("chat_save", "saving their own message from the chat", async () => {
        const once = await send("/api/inspirations", "POST", body, me.token, sameKey);
        expect(once.status).toBe(201);
        savedId = ((await once.json()) as Json).inspiration.id;
        const again = await send("/api/inspirations", "POST", body, me.token, sameKey);
        expect(again.status).toBe(200);
        expect(((await again.json()) as Json).inspiration.id).toBe(savedId);
      });
      expect(await t.sql`SELECT id FROM inspirations WHERE profile_id=${profileId} AND text=${who.message}`).toEqual([{ id: savedId }]);
    }

    /* ═══ h. A SAVE LEFT OUT OF MEMORY, THEN DELETED ══════════════════ */
    const citedFirst = async () => (await chat()).messages.flatMap((row: Json) => row.citations ?? []).filter((row: Json) => row.id === ids.first);
    expect((await citedFirst()).length).toBeGreaterThanOrEqual(1);
    {
      /* The first save is one of the two the held line was written from. */
      expect(groundsOf((await lead())!)).toContain(ids.first);
      const beforeLeavingOut = assessments();
      const review = (await ask(`/api/inspiration-relevance/${ids.first}`)).body.item;
      script.otherwise = true;
      await step("exclude_save", "leaving out of memory a save the line was written from", async () => {
        expect((await ask(`/api/inspiration-relevance/${ids.first}`, "POST", { requestId: randomUUID(), sourceRevision: review.sourceRevision,
          reviewVersion: review.reviewVersion, choice: "not_relevant" })).status).toBe(200);
        /* Before the refresh lands, only saves that still stand are served under the line. */
        await groundSavesStand("the moment a save is left out");
      });
      script.otherwise = false;
      {
        /* THE PERSON MOVED IT, SO THE LINE IS REWRITTEN NOW, not at the day's
           refresh: the yes no longer holds a sentence about a save they took
           away, the pair gate does not hold it either, and nothing stored
           under the new line names that save. */
        expect(assessments(), "leaving out a save under the line did not ask for the reading at once").toBe(beforeLeavingOut + 1);
        const report = assessment();
        expect(report.leadHold).toMatchObject({ status: "released", reason: "ground_save_gone" });
        expect(report.leadPair.held).toBe(false);
        const next = await lead();
        expect(next?.body ?? null, "the line written from a save left out of memory still stands").not.toBe(afterNo.body);
        if (next) inTheirLanguage(next.body, "the line after a save was left out");
        const stored = await t.sql`SELECT e.ground_save_ids FROM top_of_mind_entries e JOIN top_of_minds a ON a.id=e.top_of_mind_id
          WHERE a.profile_id=${profileId} AND a.status='live' AND e.dismissed_at IS NULL`;
        expect(JSON.stringify(stored), "a live line still stores the save left out of memory").not.toContain(ids.first);
        readingWithinItsLimit("the reading after a save was left out");
      }
      /* The link, the ground saves and the chat's sources stop reading it. */
      for (const place of ["fog", "beacon"] as const) {
        const served = (await ask(`/api/inspirations/${ids[place]}/reaction`)).body;
        expect(JSON.stringify(served), "a link still shows a save left out of memory").not.toContain(ids.first);
        expect(JSON.stringify(served)).not.toContain(who.saves.first.text);
        /* What is served in its place is an earlier save still in memory, never the save itself. */
        if (served.link) expect(new Date(served.link.save.savedAt).getTime()).toBeLessThan(Date.now() - who.saves[place].daysAgo * DAY);
      }
      await groundSavesStand("after leaving a save out");
      expect(await drawing(ids.beacon), "a drawing still shows a save left out of memory").toEqual({ phase: "none" });
      expect(await pictureOf(), "a reply's picture still shows a save left out of memory").toBeUndefined();
      expect((await liveEntries()).flatMap((entry) => (entry.groundSaves ?? []).map((row: Json) => row.inspirationId))).not.toContain(ids.first);
      /* The chat goes on without it: the next reply is not given its words. */
      conversation = await chat();
      await step("chat_message", "a message after the save was left out", async () => {
        expect((await ask(`/api/conversations/${chatId}/messages`, "POST", { id: randomUUID(), content: who.message, revision: conversation.revision, requestReply: true })).status).toBeLessThan(300);
      });
      const given = calls.filter((row) => row.method === "answerConversation").at(-1)!.input;
      expect(JSON.stringify(given), "the model was given a save left out of memory").not.toContain(who.saves.first.text);
      /* STILL SHOWN TO THEM, NEVER GIVEN TO THE MODEL (conversation-material.ts):
         the card under the earlier reply still opens with the save's words,
         because it is still theirs and still in their list. Only a deleted
         save's card lets go, below. */
      for (const citation of await citedFirst()) expect(citation).toMatchObject({ kind: "inspiration", available: true, preview: who.saves.first.text });
    }
    await step("delete_save", "deleting the first save", async () => {
      expect((await send(`/api/inspirations/${ids.first}`, "DELETE")).status).toBe(200);
    });
    {
      /* The link and the kept mark. */
      expect(await momentOf(ids.first)).toBeUndefined();
      expect(await momentOf(ids.fog)).toMatchObject({ linked_id: null, kept: false });
      expect(await momentOf(ids.beacon)).toMatchObject({ linked_id: null, kept: false });
      for (const place of ["fog", "beacon"] as const) {
        const served = JSON.stringify((await ask(`/api/inspirations/${ids[place]}/reaction`)).body);
        expect(served).not.toContain(ids.first);
        expect(served).not.toContain(who.saves.first.text);
      }
      /* The ground saves under every line. */
      await groundSavesStand("after the delete");
      expect((await liveEntries()).flatMap((entry) => (entry.groundSaves ?? []).map((row: Json) => row.inspirationId))).not.toContain(ids.first);
      /* The chat's citations and its cards: marked gone, and none of its words served. */
      const gone = await citedFirst();
      expect(gone.length).toBeGreaterThanOrEqual(1);
      for (const citation of gone) { expect(citation).toMatchObject({ available: false }); expect(citation.preview ?? null).toBeNull(); }
      expect(JSON.stringify((await ask(`/api/conversations/${chatId}/context`)).body)).not.toContain(who.saves.first.text);
      expect((await ask(`/api/inspirations/${ids.first}`)).status).toBe(404);
      expect(await t.sql`SELECT id FROM signal_evidence WHERE inspiration_id=${ids.first}`).toEqual([]);
    }

    /* Every model call of the journey, writers and judges alike, was told the person's language. */
    expect(calls.filter((row) => row.input?.preferredLocale !== who.locale).map((row) => row.method)).toEqual([]);
    expect([...new Set(calls.map((row) => row.method))]).toEqual(expect.arrayContaining(
      ["reactToSave", "extractSignalCandidates", "synthesizeTopOfMind", "distillPrinciples", "askNextQuestions", "answerConversation"]));

    /* ═══ i. THE ACCOUNT IS ERASED ════════════════════════════════════ */
    const tables = (await t.sql`SELECT table_name FROM information_schema.tables WHERE table_schema=${t.schemaName} AND table_type='BASE TABLE'`)
      .map((row) => row.table_name as string).sort();
    const rowsIn = async () => {
      const counts = new Map<string, number>();
      for (const table of tables) counts.set(table, ((await t.sql`SELECT count(*)::int AS n FROM ${t.sql(table)}`)[0]!.n as number));
      return counts;
    };
    /* The journey really did write widely, so "nothing left" below is not an empty claim. */
    const before = await rowsIn();
    expect([...before].filter(([, count]) => count > 0).length, "the journey touched too few tables to prove an erasure").toBeGreaterThanOrEqual(30);
    await step("erase", "erasing the account", async () => {
      const erased = await app.request("/api/auth/me", { method: "DELETE", headers: { Authorization: `Bearer ${me.token}`, "Content-Type": "application/json" },
        /* The password the journey signed up with: the door asks for it again (G17). */
        body: JSON.stringify({ confirmation: "DELETE", currentPassword: "synthetic-password" }) });
      expect(erased.status).toBe(200);
    });
    /* This person is the only one in the database, so every table the schema
       has must be empty. A table added tomorrow without erasure fails here. */
    expect([...await rowsIn()].filter(([, count]) => count > 0).map(([table, count]) => `${table}: ${count}`)).toEqual([]);
    expect((await ask("/api/top-of-mind")).status).toBe(401);

    /* Nothing reached the network but the embedding table, and that was used. */
    expect(network).toEqual([]);
    expect(embeddingCalls).toBeGreaterThan(0);
    /* No line was refused on the way: every reaction, link, lead, opener and reply above was served. */
    expect(logs.filter((row) => typeof row[0] === "string" && /\[save-reaction\] refused|\[top-of-mind\] .*failed/iu.test(row[0] as string))).toEqual([]);
    /* Every step of the journey's table was walked. */
    expect([...new Set(ledger.map((row) => row.key))]).toEqual(["first_save", "second_save", "later_save", "linking_save", "open_save", "refresh", "not_quite", "dismiss",
      "lead_yes", "refresh_held", "principle_answer", "principle_edit", "chat_open", "chat_message", "chat_picture", "chat_save", "exclude_save", "delete_save", "erase"]);
    /* The calls each answer cost, for the record of this change: a yes or a
       no to a principle used to buy a whole reading (8 to 9 calls here). */
    expect(ledger.filter((row) => row.key === "principle_answer" || row.key === "lead_yes").map((row) => row.made.length)).toEqual([0, 0, 0]);
  }, 180_000);
});
