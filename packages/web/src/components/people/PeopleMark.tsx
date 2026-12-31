/**
 * SOMEBODY, SMALL: their body in their colour, still. One picture a colour, drawn once,
 * so a long talk is not a hundred creatures breathing.
 */
import { useMemo } from "react";

import { renderScale } from "../../canvas/scale";
import { rampFromCss } from "../../canvas/palette";
import { OWNER_BEING } from "../../character/body";
import { REST_BLEED, lavenderRamp, restPose } from "../../character/raster";

const drawn = new Map<string, string>();
function picture(size: number, light: [number, number, number] | null): string | null {
  const key = `${size}:${light?.join() ?? "waka"}`, was = drawn.get(key);
  if (was) return was;
  const pad = Math.ceil(size * REST_BLEED), box = size + pad * 2, dpr = renderScale(box, box), node = document.createElement("canvas");
  node.width = node.height = Math.ceil(box * dpr);
  const g = node.getContext("2d");
  if (!g) return null;
  const ramp = rampFromCss(document.documentElement);
  g.scale(dpr, dpr); g.translate(pad, pad);
  /* no mark rather than no page */
  try { restPose(g, size, light ? lavenderRamp(ramp, light) : ramp, OWNER_BEING, 1, dpr); } catch { return null; }
  drawn.set(key, node.toDataURL());
  return drawn.get(key)!;
}

export function PeopleMark({ light, size = 20 }: { /** Null: WAKA itself. */ light: [number, number, number] | null; size?: number }): JSX.Element | null {
  const source = useMemo(() => picture(size, light), [size, light]);
  return source ? <img className="waka-people-mark" src={source} width={size * (1 + REST_BLEED * 2)} height={size * (1 + REST_BLEED * 2)} alt="" aria-hidden="true" /> : null;
}
