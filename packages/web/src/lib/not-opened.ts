/**
 * WAKA DID NOT OPEN, AND SAYS SO (2026-12-30). When the app's own files cannot be had
 * (its sheet on a bad line is enough) nothing of it is ever drawn, and the three lights
 * of the document went on for ever. One plain line and a press that opens it again.
 * It has no sheet to lean on, so what it looks like is written here; the same words as
 * `NoWords` (`stand-up.tsx`), in both languages, theirs first.
 */
import { FACE } from "./face";
import { readStoredLocale, supportedLocaleValues } from "./i18n";
import hello from "./i18n/messages/hello.json";

export function notOpened(): void {
  const root = document.getElementById("root");
  /* Something is drawn already: that speaks for itself. */
  if (!root?.querySelector(".on-its-way")) return;
  const mine = readStoredLocale(), both = [mine, ...supportedLocaleValues.filter((one) => one !== mine)];
  const make = (tag: string, css: string, ...of: Array<Node | string>) => { const node = document.createElement(tag); node.style.cssText = css; node.append(...of); return node; };
  const said = (key: "notReached" | "worldRetry", css: string) => both.map((one) => { const line = make("span", css, hello[one][key]); line.lang = one; return line; });
  const again = make("button", "margin-top:12px;padding:12px 20px;min-height:44px;font:inherit;color:inherit;background:none;border:1px solid currentColor;border-radius:22px;cursor:pointer", ...said("worldRetry", "margin:0 6px"));
  again.addEventListener("click", () => window.location.reload());
  const box = make("main", "position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;padding:24px;text-align:center;font-size:16px;line-height:1.5;color:#f2ece1;background:#06080d", ...said("notReached", ""), again);
  box.style.fontFamily = FACE;
  box.setAttribute("role", "alert");
  root.replaceChildren(box);
}
