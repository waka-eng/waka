/**
 * ═══ WHERE HELP IS, FOR SOMEBODY WHO IS BEING HURT (2026-12-30) ═══════════
 *
 * THE ONE PLACE these words and their numbers are written for a chat with WAKA and a chat
 * between people. Pure: it imports nothing. The page behind a 메모 has its own two calls
 * (`SomebodyThere.tsx`), which this does not reach.
 */
interface Help { readonly ko: string; readonly en: string }
/** 109 answers day and night; 119 is for danger now. Elsewhere no number: WAKA does not know where they are. */
const TODAY: Help = {
  ko: '혼자 있지 말고, 믿는 사람이나 109에 지금 연락해요. 밤에도 받아요. 지금 위험하면 119예요. 저는 곁에 있어 줄 수가 없어요.',
  en: "Don't stay alone with this. Reach someone you trust, or a crisis or emergency line where you are, now. I can't be that for you.",
};
/** PROPOSED, NOT USED: the founder has not said yes to these numbers, and a person has to check them first. */
export const HURT_HELP_PROPOSED: Help = {
  ko: '지금 위험하면 112예요. 전화하기 어려우면 문자로 보내도 돼요. 누가 때리거나 원하지 않는데 손댔다면 1366에서 밤에도 들어 줘요. 누구나 걸 수 있어요.',
  en: "If you're in danger now in Korea, it's 112. If it's hard to call, you can send a text. If somebody hits you, or touches you when you don't want it, 1366 listens at night too. Anyone can call.",
};
/** What is said. Once the founder says yes, this one line is changed. */
export const HURT_HELP: Help = TODAY;
