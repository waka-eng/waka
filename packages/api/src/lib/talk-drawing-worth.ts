/**
 * ═══ IS A PICTURE OF THIS REPLY LIKELY WORTH A PRESS? (founder, 2026-12-28) ═══
 *
 * "I do want to be cautious about the model cost." The act under a reply is
 * offered only when code can already see that the thought is about how things
 * stand to each other AND there are enough of the person's own things for a
 * picture to be made of. Asking a model would cost every reply a call or a
 * few words; this costs nothing and never makes a reply wait.
 *
 * A miss is cheap (no act stands there, and "그려 줘" still works). A wrong
 * offer is not: they press and are told it says more in words. So it leans
 * to no. Pure.
 */
import { asksForPicture, isNod, saidHeavy, turnMove } from './conversation-turn.js';
import { hangulShare } from './save-reaction-gates.js';

/* Hard days are wider than the words `heavyTalk` steps aside for. Nobody's grief is offered as a diagram. */
export const HARD_DAY = /\b(?:died|passed away|funeral|grie(?:f|ving)|panic attack|can(?:'|’)?t (?:cope|breathe|go on)|breaking down|sobbing|cried all|hospice|miscarr\w*|abus(?:e|ed|ive)|assault\w*|hopeless|worst (?:day|week))\b|돌아가셨|장례|세상을 떠|하늘나라|공황|숨이 안 쉬|숨을 못 쉬|무너질 것|무너졌|(?:계속|밤새|펑펑|엉엉) ?울|버틸 수가 없|못 버티|견딜 수가 없|너무 (?:힘들|괴로|외로)|유산했|최악|(?:다|완전|전부) ?망했|학대|폭행|맞고 ?(?:자랐|살)/iu;
/* What a reply about how things stand to each other says. Alone none of these proves it. */
const STANDS = [
  /* against: "X는 …고/지만/데 Y는 …", and what says so outright */ /(?:은|는|엔|건|도) [^.?!]{2,26}(?:고|지만|는데|은데|던데),? [^.?!]{2,26}(?:은|는|엔|건) |둘로 (?:갈|나)|반대로|반대쪽|거꾸로|(?:이|가|보다) ?아니라|말고|보다는?(?=[\s,])|대신|(?:한|다른|어느|이|그|저)쪽|사이(?:에|가|를)|\b(?:on one side|on the other|lean(?:s|ing)? the other|instead|rather than|and not|the other way|opposite|against|versus|between|not (?:the|a|about|because) [^.]{2,60}\bbut|(?:is|are|was|were) about [^.]{2,50}\b(?:is|are|was|were) about)\b/iu,
  /* shared: "야시장도, 어시장도" */ /[가-힣]{2,}도,? [^.?!]{0,16}[가-힣]{2,}도 |둘 다|셋 다|똑같|같은 (?:걸|것|게|일|말|데|쪽|자리|얘기)|(?:와|과|랑|이랑|하고) (?:같|비슷|닮)|비슷해|닮았|겹쳐|공통|\b(?:both|the same|alike|in common|share[sd]?)\b/iu,
  /* round: "미루고, 미뤄서 더" */ /다시 [^.]{0,20}(?:돌아|시작|처음|찾)|돌고 ?돌|(?:할|갈|질|올|일|릴)수록|서 (?:더|또) |또 [^.]{0,20}(?:되|하)게|\b(?:the more|keeps? \w+ing|again and again|back to where|in turn|feeds?)\b/iu,
  /* passed over */ /안 (?:간|고른|한|산|보낸|쓴) (?:쪽|길|거|게|건)|(?:놓친|포기한|그만둔|접은|지나친)|\b(?:didn(?:'|’)?t (?:take|choose|send|go)|gave up|passed over|left out|never (?:sent|took|tried))\b/iu,
  /* rests on */ /(?:덕분|필요 ?(?:없|했|해)|순서|받쳐|받치|밑에는|밑에 있|위에 서|버팀|디딤|없으면|있어야)|\bbecause [^?!]{4,90}\bbecause\b|\b(?:holds? (?:it |that |them )?up|held (?:it |that |them )?up|rests? on|underneath|stands? on|without (?:it|that|them))\b/iu,
] as const;

/** Words of their own this turn that are enough to be one side of a picture. */
const SAYS_SOMETHING = { hangul: 12, words: 6 } as const;
const enough = (text: string) => hangulShare(text) > 0.3 ? (text.match(/[가-힣]/gu)?.length ?? 0) >= SAYS_SOMETHING.hangul : (text.match(/[\p{L}'’]+/gu)?.length ?? 0) >= SAYS_SOMETHING.words;

const goesOn = (text: string) => (text.match(/[가-힣]/gu)?.length ?? 0) >= 6 || (text.match(/[A-Za-z'’]+/gu)?.length ?? 0) >= 4;

export interface WorthInput {
  /** Everything the person said that is in view, oldest first. */ said: readonly string[];
  /** The reply the picture would be of. */ reply: string;
  /** Different inspirations of theirs the reply stands on, still as they were. */ cited: number;
  /** The same for the replies before it, when they typed that they want to see it. */ citedBefore?: number;
}
/** `asked`: they typed that they want to see it. `likely`: the act may be offered. Null: nothing stands there. */
export function worthDrawing({ said, reply, cited, citedBefore = 0 }: WorthInput): 'asked' | 'likely' | null {
  const latest = said.at(-1) ?? '', move = turnMove(latest);
  if (!latest.trim() || saidHeavy(said) || said.slice(-4).some(text => HARD_DAY.test(text))) return null;
  /* Asked for, with something in the talk to draw. */
  if (asksForPicture(latest)) return cited + citedBefore > 0 || said.slice(0, -1).some(enough) ? 'asked' : null;
  /* "그래서 점점 작게 쳐" is short and goes on with it; "응", "음 글쎄" and "아니" do not. */
  if (move !== 'says' && move !== 'asks' && !(move === 'short' && !isNod(latest) && goesOn(latest))) return null;
  if (!cited || !STANDS.some(shape => shape.test(reply))) return null;
  /* Two things of theirs under it, or one and what they have been saying these last turns. */
  return cited >= 2 || enough(said.slice(-3).join('\n')) ? 'likely' : null;
}
