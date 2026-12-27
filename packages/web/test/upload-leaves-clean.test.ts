/**
 * A PHOTO LEAVES THIS DEVICE WITHOUT WHERE IT WAS TAKEN (compliance gap G12).
 *
 * An upload goes from the browser straight to the file store, so the browser
 * is the only place the bytes can be cleaned. Three things are held here:
 * the bytes PUT carry no place, device, XMP or comment; the size the ticket
 * signs and the size finalize names are the size of what was PUT; and no
 * source file asks for an upload ticket without cleaning first.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `fetch` is the wire (the API's ticket
 * and finalize answers, and the file store's PUT, whose body is what is
 * inspected). The cleaning, the clients and the real fixture pictures
 * (`packages/api/test/fixtures/pictures`, each with a GPS position) are real.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, expect, it, vi } from "vitest";

import { uploadMessageAttachment } from "../src/lib/api/attachments";
import { attachToNote } from "../src/lib/attach-to-note";
import { cleanedForUpload } from "../src/lib/clean-upload";

const here = dirname(fileURLToPath(import.meta.url));
const picture = (name: string, type: string) => new File([new Uint8Array(readFileSync(resolve(here, "../../api/test/fixtures/pictures", name)))], name, { type, lastModified: 1_700_000_000_000 });
const latin = async (blob: Blob) => Buffer.from(await blob.arrayBuffer()).toString("latin1");
/** The camera, the XMP latitude, the comment, and the GPS directory's own tag in either byte order. */
const PLACES = ["WAKA-TEST-CAMERA", "GPSLatitude", "Seoul", "\x88\x25\x00\x04", "\x25\x88\x04\x00"];
const carried = async (blob: Blob) => { const all = await latin(blob); return PLACES.filter((word) => all.includes(word)); };
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
afterEach(() => vi.unstubAllGlobals());

it.each([["gps.jpg", "image/jpeg"], ["gps.png", "image/png"], ["gps.webp", "image/webp"]])("%s is cleaned, and stays the same named file", async (name, type) => {
  const chosen = picture(name, type);
  expect((await carried(chosen)).length, "the fixture must carry a place, or this proves nothing").toBeGreaterThan(1);
  const cleaned = await cleanedForUpload(chosen);
  expect(await carried(cleaned)).toEqual([]);
  expect(cleaned).toBeInstanceOf(File);
  expect([cleaned.name, cleaned.type, cleaned.lastModified]).toEqual([name, type, 1_700_000_000_000]);
  expect(cleaned.size).toBeLessThan(chosen.size);
});

it("what is not a picture is the same object, unread past its first bytes", async () => {
  const pdf = new File(["%PDF-1.7 a plan"], "plan.pdf", { type: "application/pdf" });
  expect(await cleanedForUpload(pdf)).toBe(pdf);
  const voice = new Blob([new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4, 5, 6, 7, 8, 9])], { type: "audio/webm" });
  expect(await cleanedForUpload(voice)).toBe(voice);
});

it("a chat photo: the bytes PUT carry no place, and every step names their size", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(reply({ profileId: "p", uploadUrl: "https://bucket.example/put", key: "profiles/p/attachments/1.jpg", expiresAt: "", headers: { "Content-Type": "image/jpeg" } }))
    .mockResolvedValueOnce(new Response(null, { status: 200 }))
    .mockResolvedValueOnce(reply({ attachment: { id: "a1", conversationId: "c", messageId: "m1", staged: true, type: "image", name: "gps.jpg", contentType: "image/jpeg", size: 1, createdAt: "2026-12-27T00:00:00Z" } }, 201));
  vi.stubGlobal("fetch", fetch);
  const chosen = picture("gps.jpg", "image/jpeg");
  await uploadMessageAttachment({ profile: "p", conversationId: "c", messageId: "m1", file: chosen, contentType: "image/jpeg", type: "image" });
  const sent = fetch.mock.calls[1]![1].body as Blob;
  expect(fetch.mock.calls[1]![1].method).toBe("PUT");
  expect(await carried(sent)).toEqual([]);
  expect(sent.size).toBeLessThan(chosen.size);
  expect(JSON.parse(fetch.mock.calls[0]![1].body).size).toBe(sent.size);
  expect(JSON.parse(fetch.mock.calls[2]![1].body).size).toBe(sent.size);
});

it("a photo onto a save: the same", async () => {
  const fetch = vi.fn()
    .mockResolvedValueOnce(reply({ profileId: "p", uploadUrl: "https://bucket.example/put", key: "profiles/p/attachments/2.jpg", expiresAt: "", headers: { "Content-Type": "image/jpeg" } }))
    .mockResolvedValueOnce(new Response(null, { status: 200 }))
    .mockResolvedValueOnce(reply({ attachment: { id: "a2" } }, 201));
  vi.stubGlobal("fetch", fetch);
  const chosen = picture("gps.jpg", "image/jpeg");
  await attachToNote(chosen, { noteId: "11111111-1111-4111-8111-111111111111", profileId: null, type: "image" }).catch(() => undefined);
  const sent = fetch.mock.calls[1]![1].body as Blob;
  expect(await carried(sent)).toEqual([]);
  expect(JSON.parse(fetch.mock.calls[0]![1].body).size).toBe(sent.size);
  expect(JSON.parse(fetch.mock.calls[2]![1].body).size).toBe(sent.size);
});

it("no source file asks for an upload ticket without cleaning first", () => {
  const src = resolve(here, "../src");
  const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.tsx?$/.test(name) ? [path] : [];
  });
  const asking = files(src).filter((path) => /\bpresignAttachment\(\s*\{/.test(readFileSync(path, "utf8")));
  expect(asking.length, "the upload paths moved: this gate must find them").toBeGreaterThanOrEqual(5);
  /* In each, every ticket is asked for after a cleaning in the same file. */
  const unclean = asking.filter((path) => {
    const source = readFileSync(path, "utf8");
    const tickets = [...source.matchAll(/\bawait presignAttachment\(/g)].length;
    const cleanings = [...source.matchAll(/\bawait cleanedForUpload\(/g)].length;
    return cleanings < tickets;
  });
  expect(unclean.map((path) => path.slice(src.length + 1))).toEqual([]);
});
