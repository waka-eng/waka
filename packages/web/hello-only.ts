/**
 * THE APP'S SHEET, WITH ONLY THE RULES THE HELLO COULD MEET (2026-12-29).
 *
 * The sheet is fifty kilobytes on the line and the first screen meets a tenth of
 * it. A second sheet kept by hand would be a second opinion about how the first
 * screen looks, so the build cuts this one out of the finished sheet: a rule
 * stays unless it names a class that none of the hello's own code says. When the
 * whole sheet comes in after it, every rule here is there again, later and in
 * its own order, so nothing on the screen can change by its coming.
 *
 * It errs on the side of keeping: tags, ids, attributes and states always stay.
 */

/** Up to the `{`, the `;` or the `}` that ends what starts at `at`, minding strings, comments and brackets. */
function upTo(css: string, at: number): number {
  let deep = 0;
  for (let i = at; i < css.length; i += 1) {
    const c = css[i]!;
    if (c === "\\") i += 1;
    else if (c === '"' || c === "'") { for (i += 1; css[i] !== c && i < css.length; i += 1) if (css[i] === "\\") i += 1; }
    else if (c === "/" && css[i + 1] === "*") i = css.indexOf("*/", i + 2) + 1 || css.length;
    else if (c === "(" || c === "[") deep += 1;
    else if (c === ")" || c === "]") deep -= 1;
    else if (!deep && (c === "{" || c === ";" || c === "}")) return i;
  }
  return css.length;
}
/** The `}` of the block whose `{` is at `open`. */
function endOf(css: string, open: number): number {
  let i = open + 1;
  for (;;) {
    i = upTo(css, i);
    if (i >= css.length) throw new Error("hello-only: a block of the sheet never ends");
    if (css[i] === "}") return i;
    i = css[i] === "{" ? endOf(css, i) + 1 : i + 1;
  }
}
/** A list cut at its own commas, not at those inside brackets. */
function listed(list: string): string[] {
  const out: string[] = [];
  let deep = 0, from = 0;
  for (let i = 0; i < list.length; i += 1) {
    const c = list[i]!;
    if (c === "\\") i += 1;
    else if (c === "(" || c === "[") deep += 1;
    else if (c === ")" || c === "]") deep -= 1;
    else if (c === "," && !deep) { out.push(list.slice(from, i)); from = i + 1; }
  }
  return [...out, list.slice(from)];
}

/** Whether an element made of `says` could be what this selector means. */
export function couldMean(selector: string, says: (name: string) => boolean): boolean {
  let rest = "";
  for (let i = 0; i < selector.length; i += 1) {
    const open = /^:(not|is|where|has|host|nth-child|nth-last-child|lang|dir)\(/.exec(selector.slice(i));
    if (!open) { rest += selector[i]; continue; }
    let deep = 1, end = i + open[0].length;
    for (; deep && end < selector.length; end += 1) deep += selector[end] === "(" ? 1 : selector[end] === ")" ? -1 : 0;
    /* what it must not be says nothing against it */
    if (/^(?:is|where|has)$/.test(open[1]!) && !listed(selector.slice(i + open[0].length, end - 1)).some((one) => couldMean(one, says))) return false;
    i = end - 1;
  }
  return [...rest.replace(/\[[^\]]*\]/g, "").matchAll(/\.((?:\\.|[\w-]|[^\x00-\x7F])+)/g)].every(([, name]) => says(name!.replace(/\\/g, "")));
}

/** The names some code could give an element: whole words, and the beginnings of names it finishes as it runs.
 * Not what follows a dot: that is where it looks for one (`lib/pebble.ts` lists every pebble of the app), or a part of something. */
export function namesIn(code: string): (name: string) => boolean {
  const words = new Set(code.match(/(?<![\w.-])[A-Za-z_][\w-]*/g)), begun = [...words].filter((word) => word.length > 3 && word.endsWith("-"));
  return (name) => words.has(name) || begun.some((word) => name.startsWith(word));
}

const INSIDE = /^@(?:media|supports|layer|container|starting-style|scope)\b/;

/** Without the values that nothing left here asks for: the app has two hundred names for its colours and sizes. */
function spoken(css: string, code: string): string {
  /* A value can be asked for only by one that goes. */
  for (let now = css; ;) {
    const was = now;
    const asked = new Set([...now.matchAll(/var\(\s*(--[\w-]+)/g), ...code.matchAll(/(--[\w-]+)/g)].map(([, name]) => name));
    now = now.replace(/(?<=[{;])\s*(--[\w-]+)\s*:((?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\([^()]*(?:\([^()]*(?:\([^()]*\)[^()]*)*\)[^()]*)*\)|[^;{}()"'])*)(?:;|(?=\}))/g, (whole, name: string) => (asked.has(name) ? whole : ""));
    if (was === now) return now;
  }
}

/** `css` with only what an element named by `code` could meet. */
export function helloOnly(css: string, code: string): string {
  const says = namesIn(code);
  const keep = (text: string): string => {
    let out = "", at = 0;
    while (at < text.length) {
      const end = upTo(text, at), head = text.slice(at, end).replace(/\/\*[\s\S]*?\*\//g, "").trim();
      if (text[end] !== "{") { if (head) out += `${head};`; at = end + 1; continue; }
      const close = endOf(text, end), body = text.slice(end + 1, close);
      at = close + 1;
      if (INSIDE.test(head)) { const inner = keep(body); if (inner) out += `${head}{${inner}}`; }
      else if (head.startsWith("@")) out += `${head}{${body}}`;
      else { const left = listed(head).filter((one) => couldMean(one, says)); if (left.length) out += `${left.join(",")}{${body}}`; }
    }
    return out;
  };
  const kept = spoken(keep(css), code);
  /* A movement nothing left here makes. */
  const still = kept.replace(/@(?:-webkit-)?keyframes\s+[\w-]+\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, "");
  return kept.replace(/@(?:-webkit-)?keyframes\s+([\w-]+)\s*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, (whole, name: string) => (new RegExp(`(?<![\\w-])${name}(?![\\w-])`).test(still) ? whole : ""));
}
