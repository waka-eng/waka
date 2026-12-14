/**
 * ═══ WHAT THE PHONE ACTUALLY DREW AT (`?sharpness`) ═══════════════════════
 *
 * Home's creature was soft on the founder's iPhone through three fixes, each
 * built on a theory about the device that could not be checked from here.
 * This readout is the check: open any page with `?sharpness` and a line per
 * canvas shows its backing store against its size on screen, beside the
 * scale the screen reports now. A `.jar-creature` line also proves the
 * phone is running a bundle that has the creature's own canvas.
 *
 * It does nothing without the query, draws nothing a press can land on, and
 * reads the ratio only through `renderScale` (canvas/scale.ts owns it).
 */
import { renderScale } from "../canvas/scale";

/** One line per canvas on the page, and the scale the screen reports. */
export function readSharpness(doc: Document): string[] {
  const lines = [`screen scale ${renderScale(1, 1)} · window ${doc.defaultView?.innerWidth}x${doc.defaultView?.innerHeight}`];
  for (const c of Array.from(doc.querySelectorAll("canvas"))) {
    const w = c.clientWidth;
    if (!w) continue;
    lines.push(`${c.className || "canvas"}: ${c.width}x${c.height} for ${w}x${c.clientHeight} = ${(c.width / w).toFixed(2)}x`);
  }
  return lines;
}

/** Shows the readout when the address asks for it; returns its cleanup. */
export function startSharpnessReadout(win: Window = window): () => void {
  if (!new URLSearchParams(win.location.search).has("sharpness")) return () => {};
  const doc = win.document;
  const box = doc.createElement("pre");
  box.setAttribute("aria-hidden", "true");
  box.style.cssText = "position:fixed;left:8px;right:8px;top:48px;z-index:2147483647;margin:0;padding:8px;pointer-events:none;"
    + "background:rgba(0,0,0,.78);color:#fff;font:12px/1.4 ui-monospace,monospace;white-space:pre-wrap;border-radius:8px";
  doc.body.append(box);
  const show = () => { box.textContent = readSharpness(doc).join("\n"); };
  show();
  const timer = win.setInterval(show, 500);
  return () => { win.clearInterval(timer); box.remove(); };
}
