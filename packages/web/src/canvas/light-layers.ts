/**
 * ═══ HOME'S TWO BIG SOFT PICTURES, OFF THE FULL-SCREEN CANVAS ═════════════
 *
 * The world's canvas is the whole screen at the screen's own sharpness: three
 * million pixels on a phone. Every frame it was cleared, given the four blooms
 * of the creature's glow (seven million pixels more) and then the vignette over
 * all of it, though the vignette never changes and a glow has nothing sharp in
 * it. On a slow phone that was the frame, and every press waited behind it
 * (measured 2026-12-28: 37 ms of a 41 ms frame, `docs/six-laws.md`).
 *
 * THE GLOW is drawn on a small canvas of its own, one sample per CSS pixel,
 * under the world's: its blooms are baked at about that size already, so
 * nothing is lost by letting the screen do the enlarging. THE VIGNETTE is laid
 * over the world's canvas once, and again only when its picture is another one.
 * Both are where they always were in the pile: glow, dust, vignette, creature.
 */
import { VIGNETTE } from './sprites';

export interface GlowLayer {
  /** Room for a glow of this reach round (`x`, `y`) on screen, emptied, with
      its pen set so that screen coordinates draw where they stand. Null when
      there is no canvas to draw on: the glow goes on the world's. */
  begin: (x: number, y: number, reach: number) => CanvasRenderingContext2D | null;
  /** No glow this frame. */
  idle: () => void;
  dispose: () => void;
}

const layer = (home: HTMLCanvasElement, name: string) => {
  const node = home.ownerDocument.createElement('canvas');
  node.className = name;
  node.setAttribute('aria-hidden', 'true');
  return node;
};

export function glowLayer(home: HTMLCanvasElement): GlowLayer {
  const node = layer(home, 'jar-glow'), pen = node.getContext('2d');
  home.before(node);
  let box = 0, shown = false;
  return {
    begin(x, y, reach) {
      if (!pen) return null;
      /* It only grows, and by steps: a flare must not make a new canvas a frame. */
      const wanted = Math.ceil((reach * 2) / 64) * 64;
      if (wanted > box) {
        box = wanted;
        node.width = node.height = box;
        node.style.width = node.style.height = `${box}px`;
      }
      const left = x - box / 2, top = y - box / 2;
      node.style.transform = `translate(${left.toFixed(2)}px, ${top.toFixed(2)}px)`;
      if (!shown) { node.style.visibility = 'visible'; shown = true; }
      pen.setTransform(1, 0, 0, 1, 0, 0);
      pen.globalCompositeOperation = 'source-over';
      pen.globalAlpha = 1;
      pen.clearRect(0, 0, box, box);
      pen.setTransform(1, 0, 0, 1, -left, -top);
      return pen;
    },
    idle() { if (shown) { node.style.visibility = 'hidden'; shown = false; } },
    dispose() { node.remove(); },
  };
}

export function vignetteLayer(home: HTMLCanvasElement) {
  const node = layer(home, 'jar-vignette'), pen = node.getContext('2d');
  node.style.opacity = String(VIGNETTE);
  home.after(node);
  let laid: HTMLCanvasElement | null = null;
  return {
    lay(picture: HTMLCanvasElement) {
      if (picture === laid || !pen) return;
      laid = picture;
      node.width = picture.width;
      node.height = picture.height;
      pen.drawImage(picture, 0, 0);
    },
    dispose() { node.remove(); },
  };
}
