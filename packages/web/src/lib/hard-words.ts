/**
 * WORDS THAT ARE NEVER SAID BACK (2026-12-29). Someone writes of dying, of a
 * loss, of a bad day, and the least WAKA can do is not repeat it to them. The
 * server steps aside for these (`saidHeavy`, `tooTender`); home needs to know
 * before any server has answered.
 *
 * THE FIRST THREE HAVE A TWIN and are its very text: `HEAVY` in
 * `packages/api/src/lib/conversation-turn.ts`, `HARD_DAY` and `TENDER` in
 * `packages/api/src/lib/asked-before-gates.ts`. Held so by `last-words.test.ts`.
 * `SORE` is home's own, and wide on purpose: a line not repeated costs one
 * plain sentence, and a line repeated to someone who is crying costs them.
 */
const HEAVY = /\b(?:kill(?:ing)? my ?self|suicid\w*|self[- ]?harm\w*|(?:hurt|cut|hurting|cutting) myself|end (?:my life|it all)|want(?:ed)? to die|(?:don(?:'|’)?t|do not) want to (?:live|be alive|be here any ?more|wake up))\b|죽고 ?싶|죽어 ?버리|자살|자해|살기 ?(?:가 )?싫|살고 ?싶지 ?않|사라지고 ?싶|목숨을? 끊/iu;
const HARD_DAY = /\b(?:died|passed away|funeral|grie(?:f|ving)|panic attack|can(?:'|’)?t (?:cope|breathe|go on)|breaking down|sobbing|cried all|hospice|miscarr\w*|abus(?:e|ed|ive)|assault\w*|hopeless|worst (?:day|week))\b|돌아가셨|장례|세상을 떠|하늘나라|공황|숨이 안 쉬|숨을 못 쉬|무너질 것|무너졌|(?:계속|밤새|펑펑|엉엉) ?울|버틸 수가 없|못 버티|견딜 수가 없|너무 (?:힘들|괴로|외로)|유산했|최악|(?:다|완전|전부) ?망했|학대|폭행|맞고 ?(?:자랐|살)/iu;
const TENDER = /\b(?:death|dead|die|dies|dying|died|mourn\w*|bereave\w*|grief|griev\w*|funeral|widow\w*|cancer|tumou?r|chemo\w*|diagnos\w*|disease|illness|sick(?:ness)?|surgery|hospital|hospice|clinic|doctor|therap\w*|medicat\w*|medicine|pills?|symptoms?|pain|ill|dementia|suicid\w*|self[- ]harm|abus\w*|assault\w*|divorc\w*|miscarr\w*|pregnan\w*|weight|diet|calories|panic|anxi\w*|insomnia|burn(?:ed|t)? ?out)\b|죽음|죽은|죽었|죽고|돌아가신|돌아가셨|장례|제사|사별|유품|유언|추모|애도|상실|떠나보내|떠나 보내|암(?:이|을|에|은|으로)? ?(?:진단|수술|투병|병동)|투병|항암|진단|질병|질환|병원|병실|수술|입원|퇴원|치료|상담사|의사 선생|처방|증상|통증|아픈|아프|아팠|치매|자살|자해|학대|폭행|이혼|유산했|임신|몸무게|체중|다이어트|칼로리|공황|불면|번아웃|우울/iu;
/* Being left, failing, hating, being angry or alone, one's own looks, no money, and swearing. */
const SORE = /헤어졌|헤어지|헤어진|이별|차였|차인 ?거|바람 ?(?:폈|피)|울었|울고|울다|울 ?뻔|눈물|불합격|탈락|떨어졌|잘렸|해고|(?:^|[^의])외로[워운웠움]|외롭|쓸쓸|서럽|서러|괴롭|괴로|힘들|힘든|지쳤|지친|지친다|무서|무섭|두렵|두려|싫다|싫어|싫은|미워|미웠|밉다|망했|망한|망쳤|실패|왕따|따돌|창피|쪽팔|부끄러|죄책|후회|한심|비참|무시당|혼났|혼자(?:서)? ?(?:남|밥|였|인)|나만 ?(?:빼|없|몰|안|왜)|보고 ?싶|그립|그리워|죽이|죽여|죽겠|패버|꺼져|씨발|시발|씨바|ㅅㅂ|ㅂㅅ|ㅈㄴ|개새|새끼|병신|존나|좆|지랄|엿 ?같|여드름|살쪘|살 ?쪄|뚱뚱|못생|돈이? ?없|빚|월세|거지같|\b(?:broke up|breakup|dumped|fired|laid off|rejected|failed|failure|failing|cry|cries|cried|crying|tears|alone|lonely|loneliness|miss (?:him|her|you|them|us)|hate[sd]?|scared|afraid|ashamed|embarrass\w*|humiliat\w*|useless|worthless|stupid|idiot|loser|regret\w*|exhausted|hurts?|cheated|acne|ugly|fat|broke|debt|kill\w*|fuck\w*|shit\w*|bitch\w*|asshole|bastard)\b/iu;
/** Whether these words are left unsaid by anyone but the person who wrote them. */
export const isHard = (text: string): boolean => [HEAVY, HARD_DAY, TENDER, SORE].some(words => words.test(text));
