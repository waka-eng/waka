/**
 * THE PHOTOS AND FILES OF MESSAGES NOT YET SENT, WHILE THIS PAGE LIVES
 * (2026-12-29). The server lets go of an upload with the chat it was made
 * for, so when that chat is deleted on another device the only copy left is
 * the one picked here. In memory and nowhere else: by the upload's id, until
 * the message is sent, the photo is taken off, or the person signs out.
 */
const held = new Map<string, File>();
export const holdBytes = (id: string, file: File): void => { held.set(id, file); };
export const bytesOf = (id: string): File | undefined => held.get(id);
export const letGoOfBytes = (items: ReadonlyArray<{ id: string }> | undefined): void => { for (const item of items ?? []) held.delete(item.id); };
export const forgetAllBytes = (): void => held.clear();
