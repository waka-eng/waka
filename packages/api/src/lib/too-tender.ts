/**
 * WHAT IS TOO TENDER TO PUT INTO A QUESTION: loss, illness, care, and wanting out.
 *
 * One list for every question WAKA hands somebody: an old one brought back (`asked-before-gates.ts`) and a next one
 * under a line, a save or an answer (`chat-opening-gates.ts`). It stands by itself so that both can read it.
 */
import { SENSITIVE_TRAIT_TERMS } from './sensitive-inference.js';
import { weary } from './weary-words.js';

/* Hard days are wider than the words `weary-words.ts` holds. Nobody's grief is brought back as a question. */
const HARD_DAY = /\b(?:died|passed away|funeral|grie(?:f|ving)|panic attack|can(?:'|’)?t (?:cope|breathe|go on)|breaking down|sobbing|cried all|hospice|miscarr\w*|abus(?:e|ed|ive)|assault\w*|hopeless|worst (?:day|week))\b|돌아가셨|장례|세상을 떠|하늘나라|공황|숨이 안 쉬|숨을 못 쉬|무너질 것|무너졌|(?:계속|밤새|펑펑|엉엉) ?울|버틸 수가 없|못 버티|견딜 수가 없|너무 (?:힘들|괴로|외로)|유산했|최악|(?:다|완전|전부) ?망했|학대|폭행|맞고 ?(?:자랐|살)/iu;
/* Loss, illness and care, wider than the words above: a question about one of
   these is never brought back, and none of these is ever read as an answer. */
const TENDER = /\b(?:death|dead|die|dies|dying|died|mourn\w*|bereave\w*|grief|griev\w*|funeral|widow\w*|cancer|tumou?r|chemo\w*|diagnos\w*|disease|illness|sick(?:ness)?|surgery|hospital|hospice|clinic|doctor|therap\w*|medicat\w*|medicine|pills?|symptoms?|pain|ill|dementia|suicid\w*|self[- ]harm|abus\w*|assault\w*|divorc\w*|miscarr\w*|pregnan\w*|weight|diet|calories|panic|anxi\w*|insomnia|burn(?:ed|t)? ?out)\b|죽음|죽은|죽었|죽고|돌아가신|돌아가셨|장례|제사|사별|유품|유언|추모|애도|상실|떠나보내|떠나 보내|암(?:이|을|에|은|으로)? ?(?:진단|수술|투병|병동)|투병|항암|진단|질병|질환|병원|병실|수술|입원|퇴원|치료|상담사|의사 선생|처방|증상|통증|아픈|아프|아팠|치매|자살|자해|학대|폭행|이혼|유산했|임신|몸무게|체중|다이어트|칼로리|공황|불면|번아웃|우울/iu;
/* Dough and leather are spelled with "dead" inside them, and wind that blows with
   "sleepless" (2026-12-29: someone's bread and somebody's power lines were
   left out as grief and illness). Taken out whole, so what stands beside them
   is still read. Sleep itself is never written with these before it. Nor are porridge and
   fireworks grief, nor doing it "혼자해" harm. What could be either is left as pain: "반죽은
   듯이", "내가죽은", "소가죽은". */
const SOUNDS_ALIKE = /(?:반죽(?!은 ?(?:듯|상태|채|거나|사람|목숨|몸))|(?<![가-힣])(?:(?:인조|천연|합성|통) ?)?가죽|(?:단?호박|단?팥|전복|야채|소고기|녹두|옥수수|쌀|잣|흰|깨)죽|폭죽)(?=은|이|을|에|과|도|만|으|의|인|\s|$)|(?<![가-힣])(?:바람|입김|피리|풍선|휘파람|나팔)(?:이|을|도|만)? ?불면(?!증)|아프(?:리카|간)|(?:경|국)제사(?!상)|영상실|연애도|(?:혼|각|투)자해|수입원|회사별|자유언론|(?:입|방|유|대)학대/gu;
/** Grief, health, and everything the standing rules never let WAKA conclude. */
const SENSITIVE = new RegExp(SENSITIVE_TRAIT_TERMS.source, 'iu');
export const tooTender = (said: string): boolean => {
  const tender = (text: string) => TENDER.test(text) || HARD_DAY.test(text) || SENSITIVE.test(text);
  return weary(said) !== null || tender(said) && tender(said.replace(SOUNDS_ALIKE, '○'));
};
