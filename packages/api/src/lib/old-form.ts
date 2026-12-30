/**
 * ═══ A LINE SAID THE OLD WAY IS NOT SHOWN BEHIND THE FIRST ═══
 * (founder, 2026-12-30, of a 또 드는 생각 that hedged and gave a riddle for a reason.)
 *
 * It supposes, permits or hedges. What they disliked first they dislike second. The first
 * line of a reading keeps its place whatever its form: with it gone, home would say nothing.
 *
 * BY ITS WORDS AND NOT BY ITS DATE, so it holds for what is written tomorrow too, and no
 * model is asked. Nothing is deleted: the line is stored, and stands in 그동안 든 생각.
 * One they pinned, kept, rewrote, said yes to or felt something at is theirs, and stays.
 *
 * Here is what its words tell. Who asks, and what is theirs: `unshown-lines.ts`.
 */
import { asksOrOffers } from '../../../web/src/lib/line-asks.js';

export const HEDGES = /지도 ?(?:몰라|모르)|것 같|듯해|듯싶|아마(?!추어|존)|\b(?:maybe|perhaps|probably|might(?! of\b)|(?<!\b(?:in|of|is|this|next|last|late|early|by|every|since|until) )may(?! \d)|seems?|i (?:think|guess|suppose))\b/iu;

/* "이라면", "된다면", "만약". Not noodles ("컵라면"), and not every "~면": "누르면 열려요" supposes nothing. */
const SUPPOSES_KO = /(?:^|\s)(?:만약|만일)(?=[\s에,])|[가-힣](?:(?<!바)다면|(?<!컵|신|봉지|짜장|비빔)라면)(?:은|요)?(?=[\s,.]|$)|(?:[해아어여워려져커]지|게 되|[이가] 되)면(?=[\s,.]|$)/u;
const SUPPOSES_EN = /(?<!\b(?:as|even) )\bif\b|\b(?:suppose|supposing|assuming|imagine)\b|^once\b/iu;

/* "물어봐도 될지도", "해도 좋을지도", "시작해도 돼요". "내 방에서도 될지도" is about a place. */
const PERMITS_KO = /(?:물어봐|물어 봐|[해어아] ?봐)도(?=[\s,.]|$)|(?<!에|게|한테)(?:[해봐가어아여워와써줘둬내꿔려켜쳐져펴서]|[가-힣]아)도 ?(?:될|돼|되(?!는 )|좋을|좋아|좋겠|괜찮(?!았|은 ))/u;
const PERMITS_EN = /\b(?:all right|alright|okay|ok|fine) (?:for you )?to\b|\bworth (?:asking|trying)\b|\byou (?:could|can|might|may|should) (?:just |also |first |always )*(?:ask|try|start|tell|say|write|send|show|invite|call|pick|let|go|bring|offer)\b/iu;

/** More Korean than not. */
export const korean = (text: string) => (text.match(/\p{Script=Hangul}/gu)?.length ?? 0) * 2 >= (text.match(/\p{L}/gu)?.length ?? 0);
const tidy = (line: string) => line.normalize('NFC').replace(/\s+/gu, ' ').trim();
export const supposes = (line: string): boolean => { const text = tidy(line); return (korean(text) ? SUPPOSES_KO : SUPPOSES_EN).test(text); };
export const permits = (line: string): boolean => { const text = tidy(line); return (korean(text) ? PERMITS_KO : PERMITS_EN).test(text); };

/** Of a line that states: whether it is said the old way. */
export const notBehind = (line: string): boolean => !asksOrOffers(line) && (HEDGES.test(tidy(line)) || supposes(line) || permits(line));
