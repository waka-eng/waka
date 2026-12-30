/**
 * A NEW PAGE CAN MEET THE SERVER OF THE RELEASE BEFORE IT (2026-12-30).
 *
 * A release puts up the page and the API side by side, and nothing says which is
 * there first (`sst.config.ts`: on our own domain the page does not wait for the
 * API). The server refuses a field it does not know, the whole request with it,
 * so for those minutes a photo taken from a talk's page was "refused", for good.
 *
 * So a field that is NEW, AND THAT WHAT THEY MADE IS WHOLE WITHOUT, is named here.
 * On that refusal the request goes once more without it (`writeJson`), under the
 * same request id: a refused body was never kept under it. A field with the
 * person's own words in it does not belong here: without it they would be lost
 * and nobody told. The page keeps those and says that they did not go.
 *
 * A name may leave this list once no server from before it can be met again.
 */
const CAN_GO_WITHOUT: ReadonlyArray<readonly [RegExp, readonly string[]]> = [
  /* Which talk's page it was taken from; which words of a line were pressed. The save itself is all there. */
  [/\/inspirations(?:\?|$)/, ["fromMoment", "fromList.pressed"]],
  /* What the sentence did when a face was given to it. The face is what they gave. */
  [/\/top-of-mind\/entries\/[^/]+\/reaction$/, ["to"]],
];

/** The one address whose refusal said nothing of why. A save's always names the field: one that does not is about something else. */
const SAYS_NOTHING = /\/reaction$/;

type Body = Record<string, unknown>;
const isBody = (value: unknown): value is Body => typeof value === "object" && value !== null && !Array.isArray(value);

/** Every name the refusal says it does not know, or null where it says nothing of why. */
function unknownTo(details: unknown): Set<string> | null {
  if (!isBody(details)) return null;
  return new Set(Object.entries(details).flatMap(([at, says]) => (Array.isArray(says) ? says : []).flatMap((one) =>
    typeof one === "string" && one.startsWith("Unrecognized key") ? [...one.matchAll(/"([^"]+)"/g)].map(([, name]) => (at === "body" ? name! : `${at}.${name}`)) : [])));
}

/** The same request without what this server is too old for; null when that is not why it said no. */
export function withoutWhatIsNew(path: string, payload: unknown, details: unknown): unknown {
  const may = CAN_GO_WITHOUT.find(([at]) => at.test(path))?.[1];
  if (!may || !isBody(payload)) return null;
  const unknown = unknownTo(details); if (!unknown && !SAYS_NOTHING.test(path)) return null;
  const plain = JSON.parse(JSON.stringify(payload)) as Body;
  let less = false;
  for (const name of may) {
    if (unknown && !unknown.has(name)) continue;
    const [first, inside] = name.split(".") as [string, string?], holder = inside ? plain[first] : plain, key = inside ?? first;
    if (!isBody(holder) || holder[key] === undefined) continue;
    delete holder[key];
    less = true;
  }
  return less ? plain : null;
}
