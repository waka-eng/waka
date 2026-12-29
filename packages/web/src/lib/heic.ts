/**
 * DOES THIS BROWSER DRAW AN IPHONE'S OWN PHOTO? Safari draws HEIC; no other
 * browser does, and what was saved from an iPhone stood blank there. Asked
 * once, and only when a saved one is to be shown: the browser is handed a tiny
 * one and either draws it or does not. Never read from the browser's name. If
 * it does not, `fetchAttachmentUrl` asks the server for the photo's JPEG.
 */
const TINY = 'data:image/heic;base64,AAAAJGZ0eXBoZWljAAAAAG1pZjFNaVBybWlhZk1pSEJoZWljAAABhm1ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAHBpY3QAAAAAAAAAAAAAAAAAAAAAJGRpbmYAAAAcZHJlZgAAAAAAAAABAAAADHVybCAAAAABAAAADnBpdG0AAAAAAAEAAAAjaWluZgAAAAAAAQAAABVpbmZlAgAAAAABAABodmMxAAAAAOZpcHJwAAAAxWlwY28AAAATY29scm5jbHgAAgACAAaAAAAADGNsbGkAywBAAAAAFGlzcGUAAAAAAAAAMAAAACAAAAAJaXJvdAAAAAAQcGl4aQAAAAADCAgIAAAAcWh2Y0MBA3AAAACwAAAAAAAe8AD8/fj4AAALA6AAAQAXQAEMAf//A3AAAAMAsAAAAwAAAwAecCShAAEAI0IBAQNwAAADALAAAAMAAAMAHqAUIEHBzCOIe5FlU3AgIGAIogABAAlEAcBhcshEU2QAAAAZaXBtYQAAAAAAAAABAAEGgQIDBYaEAAAAHmlsb2MAAAAARAAAAQABAAAAAQAAAboAAAB4AAAAAW1kYXQAAAAAAAAAiAAAAHQoAa+j2oBGfgsqXiqnMelLf0GcDwU3GtNMb6tC9QVSLMw7RMJ+nYNbQ26exScjEh7EtFgimFnyoiy1kQtL9fWVuFTTRqRV2K0DamxWPFHUk1Kc16b5X2l+wX//1N2uDW/oIi/j/7T6r2LyYfQCnfwpmNX4/w==';
const WAIT_MS = 3_000;

let draws: Promise<boolean> | undefined;
export function drawsHeic(): Promise<boolean> {
  return draws ??= new Promise(resolve => {
    const image = new Image(), late = setTimeout(() => resolve(false), WAIT_MS);
    const say = (does: boolean) => { clearTimeout(late); resolve(does); };
    image.onload = () => say(image.naturalWidth > 0);
    image.onerror = () => say(false);
    image.src = TINY;
  });
}
