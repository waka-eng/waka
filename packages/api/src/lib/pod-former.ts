/**
 * THE POD FORMER, DETERMINISTIC PART (goal `the-week-comes-home`, task F4).
 *
 * Pure: the same people give the same pods, whatever order they arrive in.
 * Each person is what they put in the cohort, nothing else: the moments
 * their visible saves sit under, the centroid of those saves' vectors, and
 * the city they gave when they said yes to a pod. Private saves never reach
 * this function; the caller reads only `group_inspirations`.
 *
 *   affinity(a, b) = MOMENT_WEIGHT · Jaccard(moments)
 *                  + MEANING_WEIGHT · max(0, cosine(centroids))
 *                  + CITY_BONUS when both gave the same city
 *
 * Sizes: as few pods as keep everyone in four to six; when that is
 * impossible (seven people, or fewer than four), the rest are left unplaced
 * for the organizer, never forced into a pod of the wrong size.
 *
 * Seeds are chosen far apart (the person least like those already chosen),
 * then each person, strongest pull first, joins the seed pod they are most
 * like that still has room.
 */
export const POD_MIN = 4;
export const POD_MAX = 6;
export const POD_RULE_VERSION = 'pod-former/2';
const MOMENT_WEIGHT = 0.5;
const MEANING_WEIGHT = 0.5;
const CITY_BONUS = 0.15;
/** Two people who met and BOTH said keep talking (`meetings.ts`). A one-sided
 * yes or a not now is never read, so it cannot show through a pod. */
const MUTUAL_BONUS = 1;

export interface PodCandidate {
  profileId: string;
  /** Moment ids of their cohort-visible saves. */
  moments: readonly string[];
  /** Mean of their cohort-visible saves' vectors; null without one. */
  centroid: readonly number[] | null;
  city: string | null;
  /** Classmates with whom both said keep talking. */
  mutual?: readonly string[];
  /** Never in one pod with these (`people-apart.ts`). */
  apart?: ReadonlySet<string>;
  /** What they share with each classmate, rare above common, from
      cohort-visible saves (`readCohortAffinity`). When present it replaces
      the plain talk overlap and centroid, which match a hall at chance. */
  shared?: ReadonlyMap<string, number>;
}

export interface FormedPods {
  pods: string[][];
  unplaced: string[];
}

function cosine(a: readonly number[], b: readonly number[]): number {
  if (a.length !== b.length || !a.length) return 0;
  let dot = 0; let na = 0; let nb = 0;
  for (let i = 0; i < a.length; i += 1) { dot += a[i]! * b[i]!; na += a[i]! * a[i]!; nb += b[i]! * b[i]!; }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

const cityKey = (city: string | null) => city?.trim().toLocaleLowerCase('ko') || null;

export function podAffinity(a: PodCandidate, b: PodCandidate): number {
  const ca0 = cityKey(a.city);
  const mutual0 = a.mutual?.includes(b.profileId) || b.mutual?.includes(a.profileId) ? MUTUAL_BONUS : 0;
  if (a.shared && b.shared) return (a.shared.get(b.profileId) ?? 0) + (ca0 && ca0 === cityKey(b.city) ? CITY_BONUS : 0) + mutual0;
  const ma = new Set(a.moments); const mb = new Set(b.moments);
  const union = new Set([...ma, ...mb]).size;
  const shared = [...ma].filter((m) => mb.has(m)).length;
  const moments = union ? shared / union : 0;
  const meaning = a.centroid && b.centroid ? Math.max(0, cosine(a.centroid, b.centroid)) : 0;
  const ca = cityKey(a.city);
  const mutual = a.mutual?.includes(b.profileId) || b.mutual?.includes(a.profileId) ? MUTUAL_BONUS : 0;
  return MOMENT_WEIGHT * moments + MEANING_WEIGHT * meaning + (ca && ca === cityKey(b.city) ? CITY_BONUS : 0) + mutual;
}

/** How many pods, and how many people placed: as few pods as fit four to six. */
export function podCount(n: number): number {
  if (n < POD_MIN) return 0;
  const fewest = Math.ceil(n / POD_MAX);
  return fewest * POD_MIN <= n ? fewest : Math.floor(n / POD_MIN);
}

export function formPods(candidates: readonly PodCandidate[]): FormedPods {
  const everyone = [...candidates].sort((a, b) => a.profileId.localeCompare(b.profileId));
  const isApart = (a: PodCandidate, b: PodCandidate) => Boolean(a.apart?.has(b.profileId) || b.apart?.has(a.profileId));
  /* Apart from all the others: in no pod, and not counted when they are. */
  const people = everyone.filter((a) => everyone.length < 2 || everyone.some((b) => a !== b && !isApart(a, b)));
  const k = podCount(people.length);
  if (!k) return { pods: [], unplaced: everyone.map((p) => p.profileId) };
  const placed = Math.min(people.length, k * POD_MAX);
  /* Even sizes: the first `placed % k` pods take one more. */
  const sizes = Array.from({ length: k }, (_, i) => Math.floor(placed / k) + (i < placed % k ? 1 : 0));

  const n = people.length;
  const pull = people.map((a) => people.map((b) => (a === b ? 0 : podAffinity(a, b))));
  /* First seed: the person most like everyone (the cohort's middle). */
  const total = pull.map((row) => row.reduce((s, v) => s + v, 0));
  const seeds = [total.indexOf(Math.max(...total))];
  while (seeds.length < k) {
    let best = -1; let bestScore = Infinity;
    for (let i = 0; i < n; i += 1) {
      if (seeds.includes(i)) continue;
      const nearest = Math.max(...seeds.map((s) => pull[i]![s]!));
      if (nearest < bestScore) { bestScore = nearest; best = i; }
    }
    seeds.push(best);
  }

  const pods = seeds.map((s) => [s]);
  const rest = people.map((_, i) => i).filter((i) => !seeds.includes(i));
  /* Strongest pull to any seed first, so the clearest belonging is honoured. */
  rest.sort((i, j) => Math.max(...seeds.map((s) => pull[j]![s]!)) - Math.max(...seeds.map((s) => pull[i]![s]!)) || i - j);
  const unplaced: number[] = [];
  for (const i of rest) {
    /* Like the pod as a whole, not only its seed. */
    let best = -1; let bestScore = -Infinity;
    pods.forEach((pod, p) => {
      if (pod.length >= sizes[p]! || pod.some((m) => isApart(people[i]!, people[m]!))) return;
      const score = pod.reduce((s, m) => s + pull[i]![m]!, 0) / pod.length;
      if (score > bestScore) { bestScore = score; best = p; }
    });
    if (best < 0) unplaced.push(i); else pods[best]!.push(i);
  }
  /* Whoever fits only in a pod that is full takes a seat more there; and what is left too small is no pod. */
  const fits = (i: number) => pods.filter((pod) => pod.length >= POD_MIN && pod.length < POD_MAX && pod.every((m) => !isApart(people[i]!, people[m]!)))[0];
  if (people.some((a) => a.apart?.size)) for (const i of [...unplaced.splice(0), ...pods.filter((pod) => pod.length < POD_MIN).flatMap((pod) => pod.splice(0))]) { const pod = fits(i); if (pod) pod.push(i); else unplaced.push(i); }
  return {
    pods: pods.filter((pod) => pod.length).map((pod) => pod.map((i) => people[i]!.profileId).sort()),
    unplaced: [...unplaced.map((i) => people[i]!.profileId), ...everyone.filter((p) => !people.includes(p)).map((p) => p.profileId)].sort(),
  };
}
