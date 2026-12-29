/**
 * Shared client helpers for broadcast lists (goal `broadcast-lists`, Phase 4).
 *
 * - `listSaveRequestId`: deterministic UUIDv5-shaped idempotency key that MUST
 *   match `listSaveRequestId` in `packages/api/src/lib/broadcast-lists.ts`.
 *   Pinned by the shared test vector in `test/broadcast-lists.test.ts`.
 * - `formatListItemSaveText` & `buildListItemSavePayload`: independent of UI
 *   locale so changing language never changes the saved material hash.
 * - `togetherDoorSeen` / `rememberTogetherDoor`: persisted per profile on the
 *   device so Home draws `Together / 함께` immediately without late pop-in.
 * - Reflection drafts: unsent "Add a line" words + their idempotency key stay
 *   on the device until accepted by the server.
 * - `parseBulkPaste`: CRLF-safe blank-line split turning plain pasted text or
 *   URL blocks into draft items without dropping words.
 */
import type { CreateInspirationRequest } from "./api/inspirations";
import type { ApiBroadcastItemKind } from "./api/lists";
import { readProfileText, writeProfileText, type ProfileStorageScope } from "./profile-storage";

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

/** Whether this device already saw `Together / 함께` open for this profile. */
export function togetherDoorSeen(scope: ProfileStorageScope | null): boolean {
  if (!scope) return false;
  return readProfileText(scope, "togetherDoor") === "1";
}

/** Remember whether this profile should see `Together / 함께` immediately on paint. */
export function rememberTogetherDoor(scope: ProfileStorageScope | null, shown: boolean): void {
  if (!scope) return;
  writeProfileText(scope, "togetherDoor", shown ? "1" : "");
}

export interface ListReflectionDraft {
  text: string;
  requestId: string;
}

const MAX_REFLECTION_DRAFTS = 24;

function readReflectionDraftMap(scope: ProfileStorageScope): Record<string, ListReflectionDraft> {
  try {
    const raw = readProfileText(scope, "listReflections");
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const out: Record<string, ListReflectionDraft> = {};
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (
        value &&
        typeof value === "object" &&
        typeof (value as { text?: unknown }).text === "string" &&
        typeof (value as { requestId?: unknown }).requestId === "string"
      ) {
        out[id] = {
          text: (value as { text: string }).text,
          requestId: (value as { requestId: string }).requestId,
        };
      }
    }
    return out;
  } catch {
    return {};
  }
}

function writeReflectionDraftMap(scope: ProfileStorageScope, map: Record<string, ListReflectionDraft>): void {
  const entries = Object.entries(map).slice(-MAX_REFLECTION_DRAFTS);
  writeProfileText(scope, "listReflections", entries.length ? JSON.stringify(Object.fromEntries(entries)) : "");
}

export function readListReflectionDraft(scope: ProfileStorageScope, inspirationId: string): ListReflectionDraft | null {
  return readReflectionDraftMap(scope)[inspirationId] ?? null;
}

export function writeListReflectionDraft(
  scope: ProfileStorageScope,
  inspirationId: string,
  draft: ListReflectionDraft,
): void {
  const map = readReflectionDraftMap(scope);
  if (!draft.text.trim()) {
    delete map[inspirationId];
  } else {
    map[inspirationId] = draft;
  }
  writeReflectionDraftMap(scope, map);
}

export function clearListReflectionDraft(scope: ProfileStorageScope, inspirationId: string): void {
  const map = readReflectionDraftMap(scope);
  if (!(inspirationId in map)) return;
  delete map[inspirationId];
  writeReflectionDraftMap(scope, map);
}

export interface ParsedBulkItem {
  kind: ApiBroadcastItemKind;
  body: string;
  url: string | null;
}

function parseSingleHttpUrl(block: string): URL | null {
  if (/\s/.test(block)) return null;
  try {
    const parsed = new URL(block);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Split bulk pasted text into list items on blank lines (CRLF-safe).
 * A block containing only an `http(s)://` URL becomes a `link` item with a
 * readable host/path label; all other blocks remain `text` items with every
 * word preserved intact.
 */
export function parseBulkPaste(raw: string): ParsedBulkItem[] {
  const normalized = raw.replace(/\r\n?/g, "\n").trim();
  if (!normalized) return [];
  const blocks = normalized
    .split(/\n[ \t]*\n+/)
    .map((block) => block.trim())
    .filter(Boolean);
  return blocks.map((block) => {
    const parsedUrl = parseSingleHttpUrl(block);
    if (parsedUrl) {
      const cleanPath = parsedUrl.pathname.replace(/\/$/, "");
      const label = cleanPath && cleanPath !== "/" ? `${parsedUrl.host}${cleanPath}` : parsedUrl.host;
      return {
        kind: "link" as const,
        body: label.slice(0, 200),
        url: parsedUrl.toString(),
      };
    }
    return {
      kind: "text" as const,
      body: block,
      url: null,
    };
  });
}
