/** What an answer used, in one line. A saved list is known by its first line, without the mark in front of it:
 * flattened whole it read "- … - … - …" (founder's laptop, 2026-12-30). Anything else is as it was. */
const LIST_MARK=/^\s*(?:[-*•·‣◦]|\d{1,2}[.)]|\[[ xX]?\]|[☐☑✓✔])\s+(?:\[[ xX]?\]\s+)?/u;
export function citedLine(text:string){
  const lines=text.split('\n').filter(line=>line.trim()),first=lines[0]??'';
  return (lines.some(line=>LIST_MARK.test(line))?first.replace(LIST_MARK,''):text).replace(/\s+/g,' ').trim();
}
