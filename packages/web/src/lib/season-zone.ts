/**
 * ═══ WHICH WAY THE SEASONS RUN HERE (founder, 2026-12-06: "store only a
 * season zone, never the time zone") ═══
 *
 * Echoes name the season an earlier save was made in ("in the spring"), and
 * the server needs one fact for that: north, south, or none (the tropics,
 * where "last winter" is wrong). This device works it out from its own time
 * zone and sends that word alone; the time zone never leaves the device.
 *
 * DAYLIGHT SAVING SAYS IT FIRST: a zone whose clocks go forward in July is
 * north, in January south. A zone without daylight saving is read from its
 * name: a short list of southern and tropical places, everything else north.
 * A wrong guess costs one season word, never a save or a line.
 *
 * Sent once per profile per zone (remembered on this device), so a person
 * who travels is updated, and nobody else is sent anything.
 */
import { apiPath, requestVoid } from './api/http';
import { readerTimeZone } from './words';

export type SeasonZone = 'north' | 'south' | 'none';

/* Southern places without daylight saving. */
const SOUTH = /^(Australia\/(Brisbane|Perth|Lindeman|Eucla)|America\/(Sao_Paulo|Argentina\/.+|Buenos_Aires|Montevideo|Cordoba)|Africa\/(Johannesburg|Maseru|Mbabane|Gaborone|Windhoek|Maputo)|Indian\/(Reunion|Mauritius)|Pacific\/(Noumea|Norfolk))$/;
/* Places near the equator: no seasons worth naming. */
const TROPICS = /^(Asia\/(Singapore|Kuala_Lumpur|Kuching|Jakarta|Pontianak|Makassar|Jayapura|Manila|Bangkok|Ho_Chi_Minh|Saigon|Phnom_Penh|Vientiane|Yangon|Rangoon|Colombo|Brunei|Dili)|America\/(Bogota|Lima|Caracas|Guayaquil|Panama|Costa_Rica|Managua|Tegucigalpa|El_Salvador|Guatemala|Belize|Manaus|Belem|Fortaleza|Recife|Maceio|Bahia|Porto_Velho|Boa_Vista|Rio_Branco|Cuiaba|Campo_Grande|Araguaina|Santarem|Noronha|La_Paz|Paramaribo|Cayenne|Guyana|Puerto_Rico|Santo_Domingo|Port_of_Spain|Barbados|Martinique|Jamaica)|Africa\/(Lagos|Accra|Abidjan|Dakar|Nairobi|Kampala|Addis_Ababa|Dar_es_Salaam|Kinshasa|Lubumbashi|Luanda|Douala|Libreville|Brazzaville|Kigali|Bujumbura|Mogadishu|Lusaka|Harare|Blantyre|Lome|Porto-Novo|Malabo|Sao_Tome|Bangui|Ndjamena|Niamey|Bamako|Ouagadougou|Conakry|Freetown|Monrovia|Bissau|Banjul|Djibouti|Asmara|Juba|Khartoum)|Pacific\/(Honolulu|Fiji|Guam|Port_Moresby|Tahiti|Apia|Tongatapu|Majuro|Palau|Saipan|Guadalcanal|Efate|Funafuti|Tarawa|Nauru)|Indian\/(Maldives|Chagos|Christmas|Cocos|Mahe|Comoro|Mayotte|Antananarivo))$/;

/** North, south or none, from this device's time-zone rules. */
export function seasonZoneHere(timeZone = readerTimeZone() ?? '',
  offsetAt: (at: Date) => number = at => at.getTimezoneOffset(), year = new Date().getFullYear()): SeasonZone {
  /* `getTimezoneOffset` is minutes BEHIND UTC: smaller means clocks ahead. */
  const january = offsetAt(new Date(year, 0, 15)), july = offsetAt(new Date(year, 6, 15));
  if (july < january) return 'north';
  if (january < july) return 'south';
  if (timeZone && TROPICS.test(timeZone)) return 'none';
  if (timeZone && SOUTH.test(timeZone)) return 'south';
  return 'north';
}

const sentKey = (profileId: string) => `waka:season-zone:${profileId}`;

/** Tell the server this profile's season zone, once per zone on this device. */
export async function reportSeasonZone(profileId: string, zone: SeasonZone = seasonZoneHere()): Promise<void> {
  try { if (localStorage.getItem(sentKey(profileId)) === zone) return; } catch { return; }
  await requestVoid(apiPath('/auth/me/season'), 'PATCH', { seasonZone: zone }, 'Failed to report the season zone');
  try { localStorage.setItem(sentKey(profileId), zone); } catch { /* sent again next time */ }
}
