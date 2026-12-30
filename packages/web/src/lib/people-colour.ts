/** The light of somebody's colour, from what the server says of it. The three shades are the server's own (a group that has given every colour gives them again). */
import type { ApiPeopleColour } from "./api/people";

export type Light = [number, number, number];
const seen = new Map<string, Light>();
/** The same array for the same colour, so a creature is drawn once. */
export function colourLight({ hue, shade }: Pick<ApiPeopleColour, "hue" | "shade">): Light {
  const key = `${hue} ${shade}`, was = seen.get(key);
  if (was) return was;
  const s = shade === "deep" ? 0.58 : 0.72, l = shade === "deep" ? 0.66 : shade === "pale" ? 0.89 : 0.8;
  const at = (n: number) => { const k = (n + hue / 30) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))); };
  const light: Light = [at(0), at(8), at(4)];
  seen.set(key, light);
  return light;
}
