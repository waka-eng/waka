#!/usr/bin/env tsx
/**
 * SAVES THAT WAIT ARRIVE BY THEMSELVES, ONCE EACH, IN ORDER, in a real browser.
 *
 *   cd packages/web && npx vite build --outDir <dir> --emptyOutDir
 *   pnpm e2e:saves-wait -- --dist <dir> [--port 6890] [--shots <dir>] [--locale ko-KR] [--size 390x664]
 *
 * The built app, a phone-sized Chromium, and a stand-in for the API and the
 * bucket ON A REAL PORT, so `context.setOffline(true)` cuts them exactly as
 * it cuts the network (a mocked route would go on answering). The stand-in
 * keeps one save per request id, as the API does (that half is held against
 * Postgres by the API's own tests). No account, no database, no model.
 *
 * 1. NO NETWORK. Three saves one after another, the second a picture, from
 *    home with nothing in the way. The page is closed and a new one opened
 *    with the network back: all three arrive, once each, in order.
 * 2. ANSWERS LOST. The server keeps the save and the answer never comes back
 *    (the socket is cut). Three saves: three kept, never four.
 * 3. THE WIFI THAT NEVER ANSWERS. "Connected", and nothing gets through: the
 *    note is free again in a few seconds, and it all arrives when the wifi
 *    does, though the browser never said it was offline.
 * 4. SIGNED OUT AND IN on the same phone: another person sees and sends
 *    nothing of it, and the first person's saves arrive when they are back.
 * 5. REFUSED: the one behind it arrives, then WAKA says this one did not save,
 *    and it opens from there.
 * 6. TEN PICTURES AT ONCE with no network: ten saves.
 */
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { createServer, type ServerResponse } from "node:http";
import { extname, join, resolve } from "node:path";
import { deflateSync } from "node:zlib";
import type { BrowserContext, Page } from "playwright";

import { launchChromium } from "./browser.js";

const arg = (name: string, otherwise: string) => { const at = process.argv.indexOf(`--${name}`); return at > 0 ? process.argv[at + 1]! : otherwise; };
const DIST = resolve(arg("dist", "packages/web/dist")), PORT = Number(arg("port", "6890")), SHOTS = arg("shots", ""), LOCALE = arg("locale", "ko-KR");
const [WIDTH, HEIGHT] = arg("size", "390x664").split("x").map(Number) as [number, number];
const ORIGIN = `http://localhost:${PORT}`;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

/* ── the stand-in ─────────────────────────────────────────────────────── */
interface Kept { requestId: string; row: Record<string, unknown> & { id: string; text: string; attachments: Array<{ type: string }> } }
const now = () => new Date().toISOString();
const server = { who: "one" as "one" | "two" | null, kept: { one: [] as Kept[], two: [] as Kept[] }, posts: 0, dropAnswers: 0, silent: false, refuse: "", bucket: new Set<string>() };
const reset = () => { Object.assign(server, { who: "one", kept: { one: [], two: [] }, posts: 0, dropAnswers: 0, silent: false, refuse: "", bucket: new Set() }); };
const me = () => ({ account: { id: `account-${server.who}`, email: `${server.who}@example.test`, emailVerified: true, onboardingCompletedAt: now(), isAdmin: false, hasChat: true },
  profile: { id: `profile-${server.who}`, accountId: `account-${server.who}`, type: "human", name: "지원", preferredLocale: LOCALE, onboardedAt: now() } });
const receipt = (kept: Kept) => ({ status: "ready", inspirationId: kept.row.id, profileId: kept.row.profileId });
const types: Record<string, string> = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".png": "image/png", ".json": "application/json" };

const http = createServer((request, response) => {
  const url = new URL(request.url!, ORIGIN), path = url.pathname, method = request.method!;
  const parts: Buffer[] = [];
  request.on("data", (part: Buffer) => parts.push(part));
  request.on("end", () => {
    const json = (body: unknown, status = 200) => { response.writeHead(status, { "content-type": "application/json" }); response.end(JSON.stringify(body)); };
    if (!path.startsWith("/api/") && !path.startsWith("/bucket/")) return file(path, response);
    if (server.silent) return; /* accepted, never answered */
    if (path.startsWith("/bucket/")) { server.bucket.add(path.slice(8)); response.writeHead(200); response.end(); return; }
    const body = () => JSON.parse(Buffer.concat(parts).toString() || "{}") as Record<string, never>;
    if (path.endsWith("/auth/logout")) { server.who = null; return json({}); }
    if (!server.who) return json(path.endsWith("/auth/signup-admission") ? { mode: "off" } : { error: "Not signed in" }, path.endsWith("/auth/signup-admission") ? 200 : 401);
    const mine = server.kept[server.who], profile = `profile-${server.who}`;
    if (path.endsWith("/auth/me") || path.endsWith("/season")) return json(me());
    if (url.searchParams.has("profile") && url.searchParams.get("profile") !== profile) return json({ error: "Profile not found" }, 404);
    if (path.endsWith("/attachments/presign")) {
      const key = randomUUID(), asked = body() as unknown as { contentType: string };
      return json({ profileId: profile, key, uploadUrl: `${ORIGIN}/bucket/${key}`, expiresAt: now(), headers: { "Content-Type": asked.contentType } });
    }
    if (path.endsWith("/inspirations") && method === "POST") {
      server.posts += 1;
      const input = body() as unknown as { text: string; kind: string; attachments?: Array<{ type: string; key?: string; name?: string; contentType?: string; size?: number }> };
      const requestId = String(request.headers["idempotency-key"]);
      if (server.refuse && input.text.includes(server.refuse)) return json({ error: "Too long", details: { fieldErrors: { text: ["너무 길어요."] } } }, 400);
      let kept = mine.find((one) => one.requestId === requestId), replayed = Boolean(kept);
      if (!kept) {
        for (const item of input.attachments ?? []) assert.ok(server.bucket.has(item.key!), "a picture is in the bucket before its save names it");
        const id = randomUUID();
        kept = { requestId, row: { id, profileId: profile, text: input.text, kind: input.kind, source: "app", category: null, visibility: "private", createdAt: now(), updatedAt: now(), reflections: [],
          attachments: (input.attachments ?? []).map((item) => ({ id: randomUUID(), inspirationId: id, type: item.type, url: "", name: item.name ?? null, contentType: item.contentType ?? null, size: item.size ?? null, createdAt: now(),
            enrichment: { status: "ready", kind: "image_description", text: null, errorReason: null, updatedAt: now(), link: null, image: { width: 40, height: 40 }, words: null } })) } };
        mine.push(kept); replayed = false;
      }
      if (server.dropAnswers > 0) { server.dropAnswers -= 1; request.socket.destroy(); return; }
      return json({ inspiration: kept.row, saveRequest: { requestId, replayed } }, replayed ? 200 : 201);
    }
    const asked = path.match(/save-requests\/([^/]+)$/);
    if (asked) {
      const kept = mine.find((one) => one.requestId === asked[1]);
      return kept ? json({ saveRequest: { requestId: kept.requestId, operation: "inspiration", inspirationId: kept.row.id, reflectionId: null, createdAt: kept.row.createdAt, processing: receipt(kept) } }) : json({ error: "No committed save found", code: "save_not_found" }, 404);
    }
    const one = path.match(/\/inspirations\/([0-9a-f-]{36})$/), found = one && mine.find((kept) => kept.row.id === one[1]);
    if (found) return json({ inspiration: found.row });
    const last = path.split("/").pop()!;
    if (last === "snapshot") return json({ profileId: profile, total: mine.length, fingerprint: null });
    if (last === "reaction" || last === "unsaid") return json(last === "reaction" ? { phase: "none" } : { reaction: null });
    const empty: Record<string, unknown> = { inspirations: { inspirations: [...mine].reverse().map(({ row }) => ({ ...row, attachments: undefined, textPreview: row.text, preview: row.text, reflectionCount: 0, attachmentSummary: row.attachments.map((item) => ({ ...item, label: "사진" })) })), total: mine.length, nextCursor: null, categories: [] },
      signals: { signals: [] }, "top-of-mind": { topOfMind: null, entries: [] }, principles: { principles: [] }, introductions: { introductions: [] }, claims: { claims: [], more: false }, harvest: { candidates: [] }, conversations: { profileId: profile, conversations: [], generationEnabled: true },
      hunch: { hunch: null }, week: { week: null }, groups: { cohorts: [], groups: [] }, profiles: { profiles: [me().profile] }, weather: { weather: { told: null, antechamber: [], days: [] } }, "inspiration-relevance": { items: [] }, "inspiration-days": { days: [], zone: "UTC" }, deleted: { deleted: [] }, themes: { themes: [] },
      sessions: { sessions: [] }, passkeys: { passkeys: [] }, "keeper-keys": { keys: [] }, status: { status: { phase: "ready", eligible: false, signalCount: 0, topOfMindCount: 0 } } };
    return last in empty ? json(empty[last]) : json({}, 404);
  });
});
function file(path: string, response: ServerResponse): void {
  let at = join(DIST, path);
  if (!existsSync(at) || statSync(at).isDirectory()) at = join(DIST, "index.html");
  response.setHeader("content-type", types[extname(at)] ?? "application/octet-stream");
  response.end(readFileSync(at));
}

/** A small PNG that differs by `shade`, so each picture is its own bytes. */
function png(shade: number): Buffer {
  const crcOf = (bytes: Buffer) => { let crc = ~0; for (const byte of bytes) { crc ^= byte; for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0); } return ~crc >>> 0; };
  const chunk = (name: string, data: Buffer) => { const head = Buffer.alloc(4), tail = Buffer.alloc(4), named = Buffer.concat([Buffer.from(name), data]); head.writeUInt32BE(data.length); tail.writeUInt32BE(crcOf(named)); return Buffer.concat([head, named, tail]); };
  const size = Buffer.alloc(13); size.writeUInt32BE(40, 0); size.writeUInt32BE(40, 4); size.set([8, 0, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", size), chunk("IDAT", deflateSync(Buffer.concat(Array.from({ length: 40 }, () => Buffer.concat([Buffer.from([0]), Buffer.alloc(40, shade)]))))), chunk("IEND", Buffer.alloc(0))]);
}

/* ── the person ───────────────────────────────────────────────────────── */
const FIELD = "textarea.jar-composer-text", SAVE = ".waka-dock-save", WAITING = ".waka-home-bar-notice[data-waiting]";
const kept = () => server.kept.one.map((one) => one.row.text || `[${one.row.attachments.map((item) => item.type).join()}]`);
const until = async (true_: () => boolean, ms: number, what: string) => { const end = Date.now() + ms; while (!true_()) { if (Date.now() > end) throw new Error(`Never happened in ${ms}ms: ${what} (kept: ${JSON.stringify(kept())})`); await new Promise((done) => setTimeout(done, 50)); } };
async function home(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();
  page.on("pageerror", (error) => { throw error; });
  await page.goto(ORIGIN); await page.locator(".waka-home-bar-field").waitFor();
  await page.waitForTimeout(800);
  return page;
}
async function saveWords(page: Page, words: string): Promise<number> {
  await page.locator(".waka-home-bar-field").click();
  await page.locator(FIELD).waitFor();
  assert.equal(await page.locator(FIELD).inputValue(), "", "the next note opens empty");
  await page.locator(FIELD).fill(words);
  const pressed = Date.now(); await page.locator(SAVE).click(); await page.locator(FIELD).waitFor({ state: "detached" });
  return Date.now() - pressed;
}
async function savePictures(page: Page, shades: number[]): Promise<void> {
  const choosing = page.waitForEvent("filechooser");
  await page.locator(".waka-home-bar-glyph").first().click();
  await (await choosing).setFiles(shades.map((shade) => ({ name: `화면 ${shade}.png`, mimeType: "image/png", buffer: png(shade) })));
  if (shades.length > 6) return; /* each its own save, no note between */
  await page.locator(SAVE).click(); await page.locator(FIELD).waitFor({ state: "detached" });
}
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: join(SHOTS, `${name}.png`) }); };

async function main(): Promise<void> {
  await new Promise<void>((done) => http.listen(PORT, done));
  const browser = await launchChromium();
  const person = async (work: (context: BrowserContext) => Promise<void>) => {
    reset();
    const context = await browser.newContext({ viewport: { width: WIDTH, height: HEIGHT }, locale: LOCALE, deviceScaleFactor: 2, isMobile: WIDTH < 900, hasTouch: WIDTH < 900 });
    await context.addInitScript((locale) => { localStorage.setItem("waka.ui.locale", locale); }, LOCALE);
    try { await work(context); } finally { await context.close(); }
  };
  try {
    await person(async (context) => {
      let page = await home(context);
      await saveWords(page, "먼저 하나, 네트워크가 있을 때");
      await until(() => kept().length === 1, 5_000, "a save with the network on");
      await page.waitForTimeout(1_500); await shot(page, "0-online");
      await context.setOffline(true);
      const first = await saveWords(page, "오프라인 첫 번째");
      await page.locator(WAITING).waitFor(); await page.waitForTimeout(900); await shot(page, "1-waiting");
      await savePictures(page, [90]);
      const third = await saveWords(page, "오프라인 세 번째");
      await page.locator(".jar-char-press").first().click(); await page.waitForTimeout(1_500); await shot(page, "1b-waiting-said-elsewhere");
      assert.equal(kept().length, 1, "nothing reached the server while offline");
      assert.ok(await page.locator(WAITING).isVisible(), "what waits is said");
      await page.close();
      await context.setOffline(false);
      page = await home(context);
      await until(() => kept().length === 4, 10_000, "all three");
      await shot(page, "2-arriving");
      await page.locator(WAITING).waitFor({ state: "detached" });
      await page.waitForTimeout(2_000); await shot(page, "3-arrived");
      assert.deepEqual(kept().slice(1), ["오프라인 첫 번째", "[image]", "오프라인 세 번째"]);
      await page.reload(); await page.waitForTimeout(3_000);
      assert.deepEqual([kept().length, server.posts], [4, 4], "nothing is sent again");
      console.log(`1. no network: three in a row, page closed, all three once and in order (the note was free after ${first} and ${third} ms)`);
    });

    await person(async (context) => {
      const page = await home(context);
      server.dropAnswers = 1; await saveWords(page, "응답이 사라진 첫 번째");
      server.dropAnswers = 2; await savePictures(page, [40]);
      await saveWords(page, "그 뒤 세 번째");
      await until(() => kept().length === 3, 60_000, "three kept");
      await page.locator(WAITING).waitFor({ state: "detached", timeout: 60_000 });
      await page.waitForTimeout(3_000);
      assert.deepEqual(kept(), ["응답이 사라진 첫 번째", "[image]", "그 뒤 세 번째"]);
      console.log("2. answers lost after the server kept the save: three kept, once each, in order");
    });

    await person(async (context) => {
      const page = await home(context);
      server.silent = true;
      const free = await saveWords(page, "대답 없는 와이파이");
      await saveWords(page, "그래도 다음 것");
      if (SHOTS) for (const at of [0, 1, 2]) { await page.waitForTimeout(700); await shot(page, `4-silent-${at}`); }
      assert.ok(free < 5_000, `the note was held for ${free} ms`);
      server.silent = false; const back = Date.now();
      await until(() => kept().length === 2, 40_000, "both after the wifi answers");
      await page.locator(WAITING).waitFor({ state: "detached" });
      assert.deepEqual(kept(), ["대답 없는 와이파이", "그래도 다음 것"]);
      console.log(`3. wifi that never answers: the note was free after ${free} ms; both arrived ${Date.now() - back} ms after it answered`);
    });

    await person(async (context) => {
      let page = await home(context);
      await context.setOffline(true);
      await savePictures(page, [120]); await saveWords(page, "내 것만");
      await page.close(); await context.setOffline(false);
      /* The session is the next person's. What signing out itself clears, and
         that it leaves these, is held by `week-outbox.test.ts`. */
      server.who = "two"; page = await home(context);
      await page.waitForTimeout(3_000);
      assert.equal(await page.locator(WAITING).count(), 0, "the next person is shown nothing of it");
      assert.deepEqual([server.kept.one.length, server.kept.two.length, server.posts], [0, 0, 0]);
      await page.close(); server.who = "one"; page = await home(context);
      await until(() => kept().length === 2, 10_000, "the first person's, when they are back");
      assert.deepEqual([kept(), server.kept.two.length], [["[image]", "내 것만"], 0]);
      console.log("4. a shared phone: nothing shown to or sent as the next person; both arrive for the first");
    });

    await person(async (context) => {
      const page = await home(context);
      await context.setOffline(true); server.refuse = "거절";
      await saveWords(page, "거절될 글"); await saveWords(page, "그 뒤의 글");
      await context.setOffline(false);
      await until(() => kept().length === 1, 10_000, "the one behind it");
      await page.getByText(/기다리던 걸 저장했어요|What was waiting is saved/).first().waitFor(); await shot(page, "5-arrived");
      /* then, in the same bubble, the one that did not */
      await page.locator("[data-refused]").waitFor(); await shot(page, "5-refused");
      await page.locator("[data-refused] .jar-char-bubble-act").click(); await page.locator(FIELD).waitFor();
      assert.equal(await page.locator(FIELD).inputValue(), "거절될 글");
      await page.waitForTimeout(600); await shot(page, "6-refused-open");
      console.log("5. a refused save says so, opens with its words, and the one behind it arrived");
    });

    await person(async (context) => {
      const page = await home(context);
      await saveWords(page, "먼저 하나"); await until(() => kept().length === 1, 5_000, "one"); await page.waitForTimeout(1_000);
      await context.setOffline(true);
      await savePictures(page, Array.from({ length: 10 }, (_, at) => 20 + at * 20));
      await page.locator(WAITING).waitFor(); await page.waitForTimeout(1_000);
      await context.setOffline(false);
      await until(() => kept().length === 11, 20_000, "ten pictures");
      await page.locator(WAITING).waitFor({ state: "detached" });
      assert.equal(server.bucket.size, 10); assert.equal(kept().filter((one) => one === "[image]").length, 10);
      console.log("6. ten pictures at once with no network: ten saves, once each");
    });
  } finally { await browser.close(); http.close(); }
  console.log("saves-wait: every step passed");
}
main().catch((error) => { console.error(error); process.exit(1); });
