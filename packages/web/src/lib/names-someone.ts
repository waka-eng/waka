/**
 * WHETHER A LINE NAMES SOMEBODY ELSE. The same rule on both sides: the server asks
 * it of what they saved, the browser of a line that never leaves the device. So
 * nothing is imported here.
 */
/* Nouns that end in 이, so "고양이가" is a cat and not somebody called 고양. */
const NOUN_IN_I = /(?:고양|멍멍|강아지|떡볶|어린|호랑|원숭|지팡|목걸|귀걸|놀|종|아|길|깊|높|넓|나|먹|손잡|미닫|옷걸|책꽂|연필꽂|젊은|늙은|멍청|부엉|개구|달팽|거북|올빼미|오뎅꼬치|튀김말|김말|계란말|달걀말|눈사람|쌍둥|막둥|외동|곰팡|더듬|미꾸라지|칼잡|돈벌|맛보|해돋|해넘|집들|나들|물놀|불놀|꽃놀|손톱깎|연필깎|재떨|양|제|초|차|사|틈|때|둘|셋|많|같|없|있|높낮|구두닦|창문닦|벌|뜨개질|한|두|세|기다림|그림|소리|사람)이$/u;
const KIN = '(?:씨|쌤|선배|후배|언니|오빠|누나|교수님|과장님|팀장님)';
const PLAIN_BEFORE = /(?:는|은|던|한|의|네|떤|운|된|할|집|교|리|과|들|촌|님|방|반|층|알바|회사|가게|카페|동네|학교|동아리)$/u;
/**
 * ANOTHER PERSON BY NAME, in the common shapes only: a handle, a name with 이가 or 씨
 * after it, a capital after "with". A bare name is not seen: the person reads every
 * line before anybody else does.
 */
export function namesSomeone(text: string): boolean {
  if (/(?:^|[^\p{L}\p{N}])@[\p{L}\p{N}_.]{2,}/u.test(text)) return true;
  for (const found of text.matchAll(/(?<![가-힣])([가-힣]{2,3}이)(?:가|랑|는|한테|네|도|를|의)?(?![가-힣])/gu)) {
    if (/이(?:가|랑|는|한테|네|를|의)$/u.test(found[0]) && !NOUN_IN_I.test(found[1]!)) return true;
  }
  for (const found of text.matchAll(new RegExp(`(?<![가-힣])([가-힣]{2,3}) ?${KIN}(?![가-힣]{2})`, 'gu'))) if (!PLAIN_BEFORE.test(found[1]!)) return true;
  return /\b(?:with|and|told|called|miss|love|for|to|by) (?!(?:I|God|Seoul|Korea|Instagram|English|Korean|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b)[A-Z][a-z]{2,}\b/u.test(text);
}
