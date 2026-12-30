import { dayKey } from './archive-days';

/** The hour a day begins at, for what home says first. */
const DAY_BEGINS_HOUR = 4;
/** The day a moment belongs to, for what home says first. */
export const openingDay = (ms = Date.now()): string => { const at = new Date(ms); at.setHours(at.getHours() - DAY_BEGINS_HOUR); return dayKey(at.getTime()); };
