/**
 * AN ADDRESS NOBODY GAVE IT (2026-12-28). A model writes web and mail
 * addresses that look right and lead nowhere, or somewhere else. Nothing it
 * writes may carry one, unless the very same address is in what it was given:
 * the person's own words, or a save of theirs. Then it may be said again.
 *
 * Pure. An address is a scheme or `www.` and what follows, a mail address, or
 * a bare name under a common ending ("example.com/read"). A Korean particle
 * straight after it is not part of it.
 */
const ADDRESS = /(?:https?:\/\/|(?<![\w.-])www\.)[^\s<>"'“”‘’「」『』가-힣]+|(?<![\w.+-])[\w.+-]+@[\w-]+(?:\.[\w-]+)+|(?<![\w.@-])[\w-]+(?:\.[\w-]+)*\.(?:com|org|net|io|co|kr|app|dev|edu|gov|info|me|ai|jp|uk)(?![\w-])(?:\/[^\s<>"'“”‘’「」『』가-힣]*)?/giu;
const trimmed = (address: string) => address.replace(/[.,!?;:…)\]}]+$/u, '');
const bare = (address: string) => trimmed(address).toLowerCase().replace(/^https?:\/\//u, '').replace(/^www\./u, '').replace(/\/+$/u, '');

export const addressesIn = (text: string): string[] => (text.normalize('NFC').match(ADDRESS) ?? []).map(trimmed);

/** Whether the text carries an address that is not, whole, in what it was given. */
export function madeUpAddress(text: string, given: readonly string[]): boolean {
  const said = addressesIn(text).map(bare);
  if (!said.length) return false;
  const known = new Set(given.flatMap(addressesIn).map(bare));
  return said.some(address => !known.has(address));
}

/** The text with the stops inside its addresses out of sight, so it can be cut into sentences; and back. */
const HIDDEN: ReadonlyArray<[string, string]> = [['.', '\ue000'], ['?', '\ue001'], ['!', '\ue002']];
export const hideAddressStops = (text: string): string => text.replace(ADDRESS, found => {
  const address = trimmed(found);
  return HIDDEN.reduce((kept, [stop, mark]) => kept.replaceAll(stop, mark), address) + found.slice(address.length);
});
export const showAddressStops = (text: string): string => HIDDEN.reduce((kept, [stop, mark]) => kept.replaceAll(mark, stop), text);
