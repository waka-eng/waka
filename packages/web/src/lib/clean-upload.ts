import { pictureWithoutMetadata } from "./picture-metadata";

/**
 * WHAT LEAVES THE DEVICE (compliance gap G12). A photo carries where it was
 * taken and with what; an upload goes straight from this browser to the file
 * store, so nothing on our side sees the bytes on the way. Every path that
 * asks for an upload ticket therefore passes its bytes through here FIRST:
 * the ticket signs an exact size, and the size must be the cleaned one.
 * (`test/upload-leaves-clean.test.ts` fails when a path asks for a ticket
 * without it.)
 *
 * Anything that is not a picture comes back as the same object. A picture
 * keeps its name, its type and which way up it goes, and nothing else.
 */
export async function cleanedForUpload<T extends Blob>(blob: T): Promise<T> {
  const head = new Uint8Array(await blob.slice(0, 12).arrayBuffer());
  const says = String.fromCharCode(...head);
  const picture = (head[0] === 0xff && head[1] === 0xd8) || says.startsWith("\x89PNG") || says.startsWith("GIF8")
    || (says.startsWith("RIFF") && says.endsWith("WEBP")) || says.slice(4, 8) === "ftyp";
  if (!picture) return blob;
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const cleaned = pictureWithoutMetadata(bytes);
  if (cleaned === bytes) return blob;
  const part = cleaned as Uint8Array<ArrayBuffer>;
  return (blob instanceof File
    ? new File([part], blob.name, { type: blob.type, lastModified: blob.lastModified })
    : new Blob([part], { type: blob.type })) as T;
}
