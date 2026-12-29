/**
 * Shared client helpers for broadcast lists (goal `broadcast-lists`).
 *
 * - `listSaveRequestId`: deterministic UUIDv5-shaped idempotency key that MUST
 *   match `listSaveRequestId` in `packages/api/src/lib/broadcast-lists.ts`.
 *   Pinned by the shared test vector in `test/broadcast-lists.test.tsx`.
 * - `formatListItemSaveText` & `buildListItemSavePayload`: independent of UI
 *   locale so changing language never changes the saved material hash.
 * - Reflection drafts & composer drafts: unsent words stay on the device.
 * - `parseBulkPaste`: CRLF-safe parser that splits blank-line paragraphs and
 *   bulleted lists, lifts trailing `— Speaker` lines into `attribution`, and
 *   recognizes both `http(s)://` and bare domain links (`waka.im/story`).
 */
import type { CreateInspirationRequest } from "./api/inspirations";
import type { ApiBroadcastItemKind } from "./api/lists";
import { profileStorageKey, type ProfileStorageScope } from "./profile-storage";

/** Fixed English question string for post-save "Add a line" reflections so
    the server's idempotency material is independent of UI locale. */
export const LIST_REFLECTION_QUESTION = "What stood out to you?";

/**
 * Deterministic UUIDv5-shaped idempotency key for saving a shared list item.
 * Keep identical to `listSaveRequestId` in `packages/api/src/lib/broadcast-lists.ts`.
 */
export async function listSaveRequestId(itemId: string, revision: number, times: number): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`list-save\n${itemId.toLowerCase()}\n${revision}\n${times}`),
  );
  const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  const variant = ((Number.parseInt(hex[16]!, 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Build the saved inspiration text from a list item. Never interpolates
 * UI-locale labels so saving the same item in EN or KO produces identical text.
 */
export function formatListItemSaveText(item: {
  body: string;
  secondaryText?: string | null;
  attribution?: string | null;
}): string {
  return [item.body, item.secondaryText, item.attribution]
    .map((part) => (typeof part === "string" ? part.trim() : ""))
    .filter(Boolean)
    .join("\n\n");
}

/** Build the private `POST /api/inspirations` body for saving a shared list item. */
export function buildListItemSavePayload(
  item: {
    id: string;
    kind: ApiBroadcastItemKind;
    body: string;
    secondaryText?: string | null;
    attribution?: string | null;
    url?: string | null;
    revision: number;
  },
  times: number,
): CreateInspirationRequest {
  const text = formatListItemSaveText(item);
  const linkUrl = item.kind === "link" && item.url ? item.url.trim() : null;
  return {
    text,
    kind: linkUrl ? "link" : "note",
    source: "app",
    arrivedVia: "list",
    ...(linkUrl ? { attachments: [{ type: "link" as const, url: linkUrl }] } : {}),
    fromList: { itemId: item.id, revision: item.revision, times },
  };
}

export interface ParsedBulkItem {
  kind: ApiBroadcastItemKind;
  body: string;
  url: string | null;
  attribution: string | null;
}

const BARE_LINK_RE = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,12}(?:\/[^\s]*)?$/i;
const BULLET_LINE_RE = /^(?:[-*•·]|\d+[.)])\s+(.+)$/;
const ATTRIBUTION_LINE_RE = /^(?:—|–|--|―|-)\s*(.+)$/;

function parseStandaloneLink(block: string): URL | null {
  if (/\s/.test(block)) return null;
  const withScheme = /^https?:\/\//i.test(block)
    ? block
    : BARE_LINK_RE.test(block)
      ? `https://${block}`
      : null;
  if (!withScheme) return null;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (!parsed.hostname.includes(".")) return null;
    return parsed;
  } catch {
    return null;
  }
}

function parseSingleBlock(block: string): ParsedBulkItem {
  const parsedUrl = parseStandaloneLink(block);
  if (parsedUrl) {
    const cleanPath = parsedUrl.pathname.replace(/\/$/, "");
    const label = cleanPath && cleanPath !== "/" ? `${parsedUrl.host}${cleanPath}` : parsedUrl.host;
    return {
      kind: "link",
      body: label.slice(0, 200),
      url: parsedUrl.toString(),
      attribution: null,
    };
  }

  const lines = block.split("\n").map((line) => line.trim()).filter(Boolean);
  if (lines.length >= 2) {
    const last = lines[lines.length - 1]!;
    const attrMatch = ATTRIBUTION_LINE_RE.exec(last);
    if (attrMatch && attrMatch[1]!.trim().length > 0 && attrMatch[1]!.trim().length <= 120) {
      const quoteBody = lines.slice(0, -1).join("\n").trim();
      if (quoteBody) {
        return {
          kind: "text",
          body: quoteBody,
          url: null,
          attribution: attrMatch[1]!.trim(),
        };
      }
    }
  }

  return {
    kind: "text",
    body: block,
    url: null,
    attribution: null,
  };
}

/**
 * Split bulk pasted text into list items (CRLF-safe):
 * - Separates paragraphs on blank lines.
 * - Splits bulleted/numbered lists (`- `, `* `, `• `, `1. `) into individual items.
 * - Lifts a trailing `— Speaker` line inside a quote block into `attribution`.
 * - Recognizes both `http(s)://` URLs and bare domain links (`waka.im/story`).
 * Never drops words.
 */
export function parseBulkPaste(raw: string): ParsedBulkItem[] {
  const normalized = raw.replace(/\r\n?/g, "\n").trim();
  if (!normalized) return [];
  const rawBlocks = normalized
    .split(/\n[ \t]*\n+/)
    .map((block) => block.trim())
    .filter(Boolean);

  const expanded: string[] = [];
  for (const block of rawBlocks) {
    const lines = block.split("\n").map((line) => line.trim()).filter(Boolean);
    if (lines.length >= 2 && lines.every((line) => BULLET_LINE_RE.test(line))) {
      for (const line of lines) {
        const match = BULLET_LINE_RE.exec(line);
        if (match && match[1]!.trim()) expanded.push(match[1]!.trim());
      }
    } else {
      expanded.push(block);
    }
  }

  return expanded.map(parseSingleBlock);
}

/** Account-scoped device-local draft persistence for broadcast editors (registered in `ON_THIS_DEVICE`). */
export function readBroadcastEditorDraft<T>(scope: ProfileStorageScope | null, storageId: string): T | null {
  const key = profileStorageKey(scope, `broadcastDraft:${storageId}`);
  if (!key) return null;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

export function writeBroadcastEditorDraft(scope: ProfileStorageScope | null, storageId: string, draft: unknown): void {
  const key = profileStorageKey(scope, `broadcastDraft:${storageId}`);
  if (!key) return;
  try {
    localStorage.setItem(key, JSON.stringify(draft));
  } catch {
    /* ignore storage quota failures */
  }
}

export function clearBroadcastEditorDraft(scope: ProfileStorageScope | null, storageId: string): void {
  const key = profileStorageKey(scope, `broadcastDraft:${storageId}`);
  if (!key) return;
  try {
    localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}
