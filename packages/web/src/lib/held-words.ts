/** WORDS THAT STAY ON ONE LINE: a small word and the one it leans on ("한 번", "안 해", "보여 주는", "the shop").
    One list, for WAKA's bubble (`BreathWords`) and for the film's last shot (`film/last-shot.ts`). */

/** Said in one breath with the word after them. */
const CLINGS = /^(?:안|못|잘|더|또|꼭|다|그|이|저|내|제|네|새|첫|몇|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열|열한|열두|스무|\p{N}+|a|an|the|to|of|in|on|at|for|and|or|but|with|by|from|my|your|his|her|their|our|its|no|not|one more)$/iu;
/** Leaning on the word before it: a place or a thing counted ("호수 옆", "열 시"), or a verb on a verb ("보내 보고", "보여 주는", "하고 싶다"). */
const LEANS = /^(?:[옆앞뒤위밖속곁끝때것거걸게수데줄번분시년달곳쯤]\p{L}?|ones?|it|them|주는|주고|준|줄|줬\p{L}*|보는|보고|보기|보자|볼까|봐야지|본다|싶\p{L}*|않\p{L}*|있기|있다|있을\p{L}*|말고|말기)$/u;
const clings = (word: string, next: string) => CLINGS.test(word) || (/^[가-힣]$/u.test(word) && !LEANS.test(word)) || LEANS.test(next);

/** Words that must stay on one line, held together: `held` stands where a line may not be broken.
    A break somebody wrote is one: "한 말이든,\n하나만" held as a pair stood as two rows in the middle of a line. */
export const together = (words: string, held: string): string => words.split("\n").map(line => {
  const parts = line.split(" ");
  return parts.map((word, i) => i + 1 < parts.length ? word + (clings(word, parts[i + 1]!) ? held : " ") : word).join("");
}).join("\n");
