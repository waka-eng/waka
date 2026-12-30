/** What stands in a field once `sent` has gone: nothing, or what was typed while it was on its way. */
export function typedSince(field: string, sent: string): string {
  const now = field.trimStart();
  return now.startsWith(sent) ? now.slice(sent.length).trimStart() : field;
}
