/**
 * ═══ SEASON WORDS (docs/craft/wow-moments-research.md, design 1, "the
 * return": "names the gap in season words") ═══
 *
 * "The last time this moved you was in the spring" is checkable in a second
 * and cannot be faked by a horoscope; "months ago" is only a distance. Code
 * picks the season and the line may only repeat it (the reaction gates
 * refuse a season word nobody gave it).
 *
 * WHICH WAY THE SEASONS RUN comes from `profiles.season_zone`: north, south
 * or none, worked out on the person's device from its time zone and sent
 * alone (founder, 2026-12-06: the time zone itself is never stored). Null or
 * none: no season is named, only the distance.
 *
 * Meteorological seasons by calendar month, read in UTC: at a month's edge a
 * few hours either way can name the neighbouring season, which a season is
 * vague enough to bear.
 */
export type SeasonZone = 'north' | 'south' | 'none';
export const SEASON_ZONES: readonly SeasonZone[] = ['north', 'south', 'none'];
export const isSeasonZone = (value: unknown): value is SeasonZone => typeof value === 'string' && (SEASON_ZONES as readonly string[]).includes(value);

type Season = 'spring' | 'summer' | 'autumn' | 'winter';
const NORTH: readonly Season[] = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'];
const FLIP: Record<Season, Season> = { spring: 'autumn', summer: 'winter', autumn: 'spring', winter: 'summer' };
const WORDS: Record<Season, { en: string; ko: string }> = {
  spring: { en: 'in the spring', ko: '봄에' },
  summer: { en: 'in the summer', ko: '여름에' },
  autumn: { en: 'in the autumn', ko: '가을에' },
  winter: { en: 'in the winter', ko: '겨울에' },
};

/** About a year: the same season again is still worth naming. */
const SAME_SEASON_WORTH_NAMING_DAYS = 300;

export function seasonOf(at: Date, zone: 'north' | 'south'): Season {
  const north = NORTH[at.getUTCMonth()]!;
  return zone === 'north' ? north : FLIP[north];
}

/**
 * The season an earlier save was made in, in words for each language, or
 * null: no zone, the tropics, or the same season as now and less than about
 * a year back ("a few weeks ago, in the winter" said in the winter tells
 * nothing).
 */
export function seasonWords(then: Date, now: Date, zone: string | null | undefined): { en: string; ko: string } | null {
  if (zone !== 'north' && zone !== 'south') return null;
  const was = seasonOf(then, zone);
  const days = (now.getTime() - then.getTime()) / 86_400_000;
  if (days < 0) return null;
  if (was === seasonOf(now, zone) && days < SAME_SEASON_WORTH_NAMING_DAYS) return null;
  return WORDS[was];
}
