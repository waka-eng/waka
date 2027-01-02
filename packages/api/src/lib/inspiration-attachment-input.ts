import { z } from 'zod';

export const MAX_INSPIRATION_ATTACHMENTS = 6;
export const MAX_ATTACHMENT_UPLOAD_BYTES = 25 * 1024 * 1024;

/**
 * WHAT "ADD FILE" ACCEPTS (2026-10-15: files in notes and chats). A positive
 * list of documents a person plausibly keeps or talks about — PDF, plain
 * text / Markdown / CSV, the Office formats and their OpenDocument twins —
 * plus the common photo formats, because a file picker hands a photo over as
 * readily as a PDF. Executables, archives and arbitrary `application/*` stay
 * out: the bucket is private and served only through short presigned GETs,
 * so the risk managed here is junk storage, not bucket compromise, and a
 * named list keeps that bounded. The size cap is the image cap (25 MiB).
 *
 * Mirrored for the browser in `packages/web/src/lib/api/file-accept.ts`.
 */
export const FILE_ATTACHMENT_CONTENT_TYPES = [
  'application/pdf',
  'text/plain',
  'text/markdown',
  'text/csv',
  'application/rtf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/vnd.oasis.opendocument.text',
  'application/vnd.oasis.opendocument.spreadsheet',
  'application/vnd.oasis.opendocument.presentation',
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
  'image/avif',
  'image/heic',
  'image/heif',
] as const;
const fileContentTypes = new Set<string>(FILE_ATTACHMENT_CONTENT_TYPES);
export function isAllowedFileContentType(value: string): boolean {
  return fileContentTypes.has(value.trim().toLowerCase());
}
/**
 * Image subtypes that can carry script when opened as a document (`image/svg+xml`).
 * Never signed for new uploads (security hardening, 2027-01-02); older stored
 * rows still receive `Content-Disposition: attachment` via `attachmentReadOverrides`.
 */
const ACTIVE_IMAGE = 'svg|svg\\+xml';
export const IMAGE_CONTENT_TYPE = new RegExp(`^image\\/(?!(?:${ACTIVE_IMAGE})$)[a-z0-9.+-]+$`, 'i');
/**
 * A PHOTO IN A CHAT is a raster photo: the image entries of the file list
 * above (jpeg, png, gif, webp, avif, heic, heif) and nothing else. Notably
 * not `image/svg+xml` — an SVG is a document that can carry script, and a
 * chat's bytes are opened by the person's own browser through a presigned
 * GET. Inspiration uploads also refuse `image/svg+xml` via `IMAGE_CONTENT_TYPE`
 * and `ALLOWED_ATTACHMENT_CONTENT_TYPE`.
 */
export const RASTER_IMAGE_CONTENT_TYPES = FILE_ATTACHMENT_CONTENT_TYPES.filter((type) => type.startsWith('image/'));
const rasterImageContentTypes = new Set<string>(RASTER_IMAGE_CONTENT_TYPES);
export function isRasterImageContentType(value: string): boolean {
  return rasterImageContentTypes.has(value.trim().toLowerCase());
}

/**
 * What the presigner will sign. A superset of the file list above: non-SVG
 * image subtypes, the recording formats, and the older document entries
 * (`zip`, `json`, `octet-stream`) earlier clients may still send to the
 * inspiration finalize route, whose behaviour is unchanged.
 */
/** Text a browser would run or render as a page. Never signed for upload:
    nothing in the product keeps one (security review, 2026-12-27). */
const ACTIVE_TEXT = 'html|xml|xsl|css|javascript|ecmascript|jscript|livescript|vbscript|x-component|x-javascript|x-ecmascript|x-server-parsed-html';
const OFFICE = 'msword|rtf|vnd\\.openxmlformats-officedocument\\.(wordprocessingml\\.document|spreadsheetml\\.sheet|presentationml\\.presentation)|vnd\\.ms-excel|vnd\\.ms-powerpoint|vnd\\.oasis\\.opendocument\\.(text|spreadsheet|presentation)';
export const ALLOWED_ATTACHMENT_CONTENT_TYPE = new RegExp(`^(image\\/(?!(?:${ACTIVE_IMAGE})$)[a-z0-9.+-]+|audio\\/(webm|mp4|mpeg|wav|x-wav|ogg)(;\\s*codecs=[a-z0-9., _-]+)?|application\\/(pdf|zip|json|octet-stream|${OFFICE})|text\\/(?!(?:${ACTIVE_TEXT})$)[a-z0-9.+-]+)$`, 'i');
const name = z.string().trim().max(255).optional();
/** THE PICTURE, SMALL (0146), as the browser made it: a JPEG and nothing else,
    by its first bytes too, and small enough to stand on the row. */
export const SMALL_PICTURE_MAX = 24_000;
/** A picture lighter than this is its own small one. `WORTH_IT` in the browser. */
export const SMALL_PICTURE_WORTH_IT = 40_000;
export const smallPictureSchema = z.string().max(SMALL_PICTURE_MAX).regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/, 'Not a small JPEG');
export const inspirationAttachmentInputSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('link'), url: z.string().trim().url().max(2048).refine((value) => /^https?:\/\//i.test(value), 'Use an HTTP or HTTPS link'), name }).strict(),
  z.object({ type: z.literal('image'), key: z.string().min(1).max(1024), name, small: smallPictureSchema.optional(),
    contentType: z.string().trim().max(255).regex(IMAGE_CONTENT_TYPE), size: z.number().int().positive().max(MAX_ATTACHMENT_UPLOAD_BYTES) }).strict(),
  z.object({ type: z.literal('audio'), key: z.string().min(1).max(1024), name,
    contentType: z.string().trim().max(255).refine((value) => value.toLowerCase().startsWith('audio/') && ALLOWED_ATTACHMENT_CONTENT_TYPE.test(value), 'Unsupported recording format'),
    size: z.number().int().positive().max(MAX_ATTACHMENT_UPLOAD_BYTES) }).strict(),
  /* A FILE IN A NOTE (2026-10-15). Same shape and the same HEAD check as a
     photo (`prepareInspirationAttachments`); no machine reading, so it is
     recorded `unavailable` rather than queued. */
  z.object({ type: z.literal('file'), key: z.string().min(1).max(1024), name,
    contentType: z.string().trim().max(255).refine((value) => isAllowedFileContentType(value) && ALLOWED_ATTACHMENT_CONTENT_TYPE.test(value), 'Unsupported file type'),
    size: z.number().int().positive().max(MAX_ATTACHMENT_UPLOAD_BYTES) }).strict(),
]);
export type InspirationAttachmentInput = z.infer<typeof inspirationAttachmentInputSchema>;

/**
 * HOW A STORED FILE IS HANDED BACK (security review, 2026-12-27).
 *
 * A read link opens on the file host, in the person's browser. A photo, a
 * recording, a PDF and plain text open as what they are. Anything a browser
 * would RUN is handed over as a download instead: an SVG keeps its type (it
 * still draws inside a picture frame, where it cannot run script) and is
 * never opened as a page; any other text, any other image subtype and a file
 * of unknown type lose their type as well. Older rows hold types the
 * presigner no longer signs, so this is decided when the link is made.
 */
const OPENS_AS_ITSELF = /^(?:audio\/[a-z0-9.+-]+|application\/(?!xhtml|xml|javascript|x-javascript|ecmascript)[a-z0-9.+-]+|text\/(?:plain|markdown|csv))$/;
export function attachmentReadOverrides(contentType: string | null | undefined): { ResponseContentDisposition?: 'attachment'; ResponseContentType?: 'application/octet-stream' } {
  const type = (contentType ?? '').split(';')[0]!.trim().toLowerCase();
  if (isRasterImageContentType(type) || OPENS_AS_ITSELF.test(type)) return {};
  if (type === 'image/svg+xml') return { ResponseContentDisposition: 'attachment' };
  return { ResponseContentDisposition: 'attachment', ResponseContentType: 'application/octet-stream' };
}
