/** A short, stable mark of a wording: the words themselves are not stored. */
export function lineMark(body: string): string {
  let hash = 5381;
  for (let index = 0; index < body.length; index += 1) hash = ((hash << 5) + hash + body.charCodeAt(index)) | 0;
  return `${body.length}.${(hash >>> 0).toString(36)}`;
}
