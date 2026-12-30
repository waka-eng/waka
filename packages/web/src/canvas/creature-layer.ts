/**
 * ═══ HOME'S CREATURE, ON A CANVAS OF ITS OWN ══════════════════════════════
 *
 * Founder, 2026-12-14, after the world's scale had been fixed twice and the
 * phone still showed a soft creature at home and a crisp one in Principles:
 * "look at how the character is rendered in the principles page and do that
 * same exact code ... in the home page as well."
 *
 * What Principles does (`components/Companion.tsx`): the creature gets a
 * small canvas of its own, and its backing store is sized from `renderScale`
 * when it draws. What home did: the creature was painted into the world's
 * full-screen canvas, whose backing store is sized when the world measures,
 * and re-measured only when an event says the screen changed. On the
 * founder's phone the world stayed at one sample per CSS pixel — magnified
 * three times — while a canvas made later on the same page was sharp.
 *
 * So this is Principles' rule, kept every frame: a canvas just big enough
 * for the body, laid right above the world's, whose scale is asked of the
 * screen each time it is drawn. Nothing has to tell it the ratio changed.
 *
 * IT SITS ON WHOLE DEVICE PIXELS. A canvas moved by a fractional CSS
 * translate is resampled by the compositor, which is the very softness this
 * exists to end. So the element is placed on the device-pixel grid and the
 * body's fraction is drawn into the canvas instead.
 */
import { renderScale } from "./scale";

/** The box around the body, in body sizes: the squash, a move's stretch,
    the nubs and the lean all fit inside it. */
const BOX_BODIES = 2.4;

export interface CreatureLayer {
  /** Places the layer around a body whose centre is at (`x`, `y`) on screen
      and returns its pen, set so that WORLD coordinates draw where they
      would have on the world's canvas (the camera is at `camX`, `camY`).
      Null when there is no canvas to draw on: draw on the world instead. */
  begin: (x: number, y: number, size: number, camX: number, camY: number, /** How far its body is stretched now, of its size. */ stretch?: number, /** It is on its way there. */ going?: boolean) => CanvasRenderingContext2D | null;
  /** Nothing of the body is on screen this frame (it stood aside, or it is
      out of view): the layer is emptied, once. */
  idle: () => void;
  dispose: () => void;
}

export function creatureLayer(home: HTMLCanvasElement): CreatureLayer {
  const doc = home.ownerDocument;
  const node = doc.createElement("canvas");
  node.className = "jar-creature";
  node.setAttribute("aria-hidden", "true");
  home.after(node);
  const pen = node.getContext("2d");
  let box = 0;
  let scale = 0;
  let shown = false;

  return {
    begin(x, y, size, camX, camY, stretch = 1, going = false) {
      if (!pen) return null;
      /* whole bodies at a time: a new size is a new backing store, and a shape
         is grown into over many frames */
      const nextBox = Math.ceil(size * (stretch > 1.6 ? Math.ceil(stretch * 1.35) : BOX_BODIES));
      const full = renderScale(nextBox, nextBox);
      /* on its way to a size this large every frame costs its whole area, and nobody sees an edge that moves; once there it is drawn sharp, once */
      const nextScale = stretch > 1.6 && going ? Math.min(full, 1.25) : full;
      if (nextBox !== box || nextScale !== scale) {
        box = nextBox;
        scale = nextScale;
        node.width = Math.ceil(box * scale);
        node.height = Math.ceil(box * scale);
        node.style.width = `${box}px`;
        node.style.height = `${box}px`;
      }
      /* the corner, snapped to the device grid */
      const left = Math.round((x - box / 2) * scale) / scale;
      const top = Math.round((y - box / 2) * scale) / scale;
      node.style.transform = `translate(${left}px, ${top}px)`;
      node.style.visibility = "visible";
      if (!shown) node.dispatchEvent(new Event("waka-drawn", { bubbles: true }));
      shown = true;
      pen.setTransform(1, 0, 0, 1, 0, 0);
      pen.globalAlpha = 1;
      pen.globalCompositeOperation = "source-over";
      pen.clearRect(0, 0, node.width, node.height);
      pen.setTransform(scale, 0, 0, scale, -(camX + left) * scale, -(camY + top) * scale);
      return pen;
    },
    idle() {
      if (!shown) return;
      shown = false;
      node.style.visibility = "hidden";
    },
    dispose() {
      node.remove();
    },
  };
}
