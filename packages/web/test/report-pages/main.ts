import "../../src/styles/fonts.css";
import "../../src/styles/font-files.css";
import settled from "../../../api/test/fixtures/report-people.settled.json";
import { renderReportPage } from "../../src/lib/report-page";
import { paperFor } from "../../src/lib/report-paper";
import { MAY_BE_POSTED, type ReportPage } from "../../src/lib/report-parts";

const folder = new URLSearchParams(location.search).get("photos"), only = new URLSearchParams(location.search).get("who");

/** A stand-in where there is no photo to load: a lit window in the dark, in a colour of its own. */
function drawnPhoto(id: string): HTMLCanvasElement {
  const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d")!, hue = [...id].reduce((sum, letter) => sum * 31 + letter.charCodeAt(0), 7) % 360;
  canvas.width = 900; canvas.height = 1200;
  const sky = ctx.createLinearGradient(0, 0, 0, 1200);
  sky.addColorStop(0, `hsl(${hue} 45% 18%)`); sky.addColorStop(1, `hsl(${(hue + 30) % 360} 40% 38%)`);
  ctx.fillStyle = sky; ctx.fillRect(0, 0, 900, 1200);
  ctx.fillStyle = `hsl(${(hue + 40) % 360} 90% 78%)`; ctx.fillRect(330, 420, 250, 360);
  return canvas;
}
async function photoNamed(id: string): Promise<HTMLImageElement | HTMLCanvasElement> {
  if (!folder) return drawnPhoto(id);
  const image = new Image(); image.src = `${folder}/${id}.jpg`;
  try { await image.decode(); return image; } catch { return drawnPhoto(id); }
}
function pixels(photo: CanvasImageSource): Uint8ClampedArray {
  const canvas = document.createElement("canvas"); canvas.width = canvas.height = 48;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!; ctx.drawImage(photo, 0, 0, 48, 48);
  return ctx.getImageData(0, 0, 48, 48).data;
}

const main = document.querySelector("main")!;
for (const person of settled) {
  if (only && only !== person.key) continue;
  const section = main.appendChild(document.createElement("section")), row = document.createElement("div");
  section.dataset.who = person.key; row.className = "row";
  section.appendChild(document.createElement("h2")).textContent = `${person.name} · ${person.who}${person.pages.length ? "" : " · nothing to print yet"}`;
  section.appendChild(row);
  const before: string[] = [];
  for (const { page, photo: id } of person.pages) {
    const photo = id ? await photoNamed(id) : null, paper = paperFor(photo ? pixels(photo) : null, JSON.stringify(page), before);
    before.push(paper.name);
    const { blob, fallbackFont } = await renderReportPage(page as ReportPage, { paper, photo, locale: person.locale as "ko-KR" | "en-US" });
    const figure = row.appendChild(document.createElement("figure")), image = figure.appendChild(new Image());
    image.src = URL.createObjectURL(blob); await image.decode();
    figure.appendChild(document.createElement("figcaption")).textContent = `${paper.name}${MAY_BE_POSTED[page.kind as ReportPage["kind"]] ? "" : " · private"}${fallbackFont ? " · WITHOUT ITS FACE" : ""}`;
  }
}
document.documentElement.dataset.done = "yes";
