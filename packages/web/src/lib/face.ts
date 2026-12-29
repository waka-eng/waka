/**
 * The one typeface, for the places a stylesheet cannot reach: a picture drawn
 * on a canvas, and a check that the files arrived.
 *
 * Founder, 2026-12-27: "폰트도 다양하게 봐봐 젤 이 프로덕트에 맞는 깔끔한
 * 옵션으로 부탁해"; "simple design is best design … apple style". Pretendard
 * alone: Latin, numerals and Hangul in one family, so a mixed sentence has no
 * seam. Stylesheets read `--waka-face` (`styles/claims.css`), and the files
 * are loaded in `styles/fonts.css`. No other file names a face
 * (`test/type-scale.test.ts`).
 */

/** The family as `styles/fonts.css` declares it. */
export const FACE_NAME = "Pretendard Variable";

/** For `ctx.font`, `document.fonts.load` and an inline style. */
export const FACE = `"${FACE_NAME}", Pretendard, "Apple SD Gothic Neo", "Malgun Gothic", sans-serif`;

/** What a picture is drawn in when the files did not arrive in time. */
export const DEVICE_FACE = 'Arial, "Apple SD Gothic Neo", sans-serif';

/**
 * EVERY SLICE OF IT, for words that are never to leave the phone. The typeface comes in ninety-two
 * files split by letter, and a browser asks for one when a letter in it is first drawn: so what
 * somebody writes would say something about itself to whoever serves them. Asked for all together,
 * the asking is the same whatever is written. About three megabytes, once.
 */
export async function wholeFace(): Promise<void> {
  await import("../styles/font-files.css").catch(() => undefined);
  document.fonts?.forEach(face => { if (face.family.replace(/['"]/gu, "") === FACE_NAME) void face.load().catch(() => undefined); });
}
