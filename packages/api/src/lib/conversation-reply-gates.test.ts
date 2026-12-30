/**
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The gates are pure: the same
 * words in give the same verdict out, with no model, database or clock.
 *
 * Founder, 2026-12-26: "chat experience SUCKs right now"; worst of generic
 * replies, slow replies, replies too long, the screen: "Literally all of
 * this". Ruled: thinking with my saves; a sharp friend, one to three
 * sentences; from a line, WAKA opens with ONE sharp question.
 */
import {describe,expect,it} from 'vitest';
import {REPLY_LIMITS,gateConversationOpener,judgeConversationReply,mendAtOnce,openerRepairLines,plainAddress,replyAsksForDetail,replyLength,replyRepairLines,settleConversationReply,tidyReplyText,unsupportedQuotes} from './conversation-reply-gates.js';
import type {ConversationOpenerInput,ConversationReplyInput} from './model-provider.js';

const input:ConversationReplyInput={preferredLocale:'en-US',groundingExpected:true,
  history:[{role:'user',content:'I keep polishing the landing page instead of sending it.'}],
  sources:[
    {kind:'inspiration',text:'Ship before it feels ready. The page is never done.',truncated:false},
    {kind:'inspiration',text:'A week spent polishing one page taught me what I was afraid of.',savedAgo:'months ago',truncated:false},
  ]};
const good={kind:'reply' as const,answer:'You saved “Ship before it feels ready”, and you are polishing again.',followUpQuestion:'Which of the two would you defend to a friend?',citations:[{sourceNumber:1,quote:'Ship before it feels ready'}]};

describe('the grounding gate',()=>{
  it('passes a short reply that quotes a save and cites it',()=>{
    expect(judgeConversationReply(good,input).problems).toEqual([]);
  });
  it('catches quoted words that are in no save and nothing the person said',()=>{
    const invented={...good,answer:'You saved “done is better than perfect”, and you are polishing again.'};
    expect(unsupportedQuotes(invented.answer,input)).toEqual(['“done is better than perfect”']);
    expect(judgeConversationReply(invented,input).problems).toContain('quote');
  });
  it('lets a reply quote what the person just wrote',()=>{
    expect(unsupportedQuotes('You said "polishing the landing page" twice now.',input)).toEqual([]);
  });
  it('catches a citation whose words are not in that source, or that names no source',()=>{
    expect(judgeConversationReply({...good,citations:[{sourceNumber:2,quote:'Ship before it feels ready'}]},input).problems).toContain('citation');
    expect(judgeConversationReply({...good,citations:[{sourceNumber:3,quote:'Ship before'}]},input).problems).toContain('citation');
  });
  it('holds a reply to its saves only when code found them close',()=>{
    const bare={...good,answer:'You are polishing again.',citations:[]};
    expect(judgeConversationReply(bare,input).problems).toEqual(['ungrounded']);
    expect(judgeConversationReply(bare,{...input,groundingExpected:undefined}).problems).toEqual([]);
    expect(judgeConversationReply(bare,{...input,sources:[]}).problems).toEqual([]);
  });
  it('mends what asking again did not: the sentence with the invented quote goes, and so does a citation that does not hold',()=>{
    const settled=settleConversationReply({kind:'reply',answer:'You saved “done is better than perfect”. You are polishing again.',followUpQuestion:null,citations:[{sourceNumber:1,quote:'never said'},{sourceNumber:2,quote:'A week spent polishing'}]},input);
    expect(settled).toEqual({kind:'reply',answer:'You are polishing again.',followUpQuestion:null,citations:[{sourceNumber:2,quote:'A week spent polishing'}]});
  });
  it('has nothing to show when every sentence rested on an invented quote',()=>{
    expect(settleConversationReply({kind:'reply',answer:'You saved “done is better than perfect”.',followUpQuestion:null,citations:[]},input)).toBeNull();
  });
  it('keeps at most two citations',()=>{
    const three={...input,sources:[...input.sources,{kind:'inspiration' as const,text:'Third save here.',truncated:false}]};
    const settled=settleConversationReply({...good,citations:[{sourceNumber:1,quote:'Ship before'},{sourceNumber:2,quote:'A week spent'},{sourceNumber:3,quote:'Third save'}]},three);
    expect(settled!.citations).toHaveLength(REPLY_LIMITS.citations);
  });
});

describe('the length and voice gate',()=>{
  const long='You saved a line about shipping. You also saved a line about polishing. Those two pull against each other. Today the polishing is winning. That is worth noticing.';
  it('catches a fourth sentence, and a reply past sixty words',()=>{
    expect(judgeConversationReply({...good,answer:long,followUpQuestion:null},input).problems).toContain('long');
    const wordy={...good,followUpQuestion:null,answer:Array.from({length:70},()=>'word').join(' ')+'.'};
    expect(replyLength(wordy.answer).words).toBe(70);
    expect(judgeConversationReply(wordy,input).problems).toContain('long');
  });
  it('counts Korean by its characters',()=>{
    const ko:ConversationReplyInput={...input,groundingExpected:undefined,history:[{role:'user',content:'계속 다듬기만 하고 있어요.'}]};
    expect(judgeConversationReply({kind:'reply',answer:'다듬는 일이 오늘은 이기고 있네요.',followUpQuestion:null,citations:[]},ko).problems).toEqual([]);
    expect(judgeConversationReply({kind:'reply',answer:'다듬는 일이 오늘은 이기고 있네요 '.repeat(12)+'.',followUpQuestion:null,citations:[]},ko).problems).toContain('long');
  });
  it('cuts to three sentences when asking again did not shorten it',()=>{
    const settled=settleConversationReply({kind:'reply',answer:long,followUpQuestion:'And what now?',citations:[]},{...input,groundingExpected:undefined})!;
    expect(replyLength(settled.answer).sentences).toBe(3);expect(settled.followUpQuestion).toBeNull();
    expect(settled.answer).toBe('You saved a line about shipping. You also saved a line about polishing. Those two pull against each other.');
  });
  it('allows more only when the last message asked for it in words',()=>{
    expect(replyAsksForDetail('Can you explain in detail?')).toBe(true);expect(replyAsksForDetail('더 자세히 말해 줄래요?')).toBe(true);
    expect(replyAsksForDetail('I keep polishing the page.')).toBe(false);
    const asked={...input,groundingExpected:undefined,history:[{role:'user' as const,content:'Walk me through it in detail.'}]};
    expect(judgeConversationReply({...good,answer:long,followUpQuestion:null,citations:[]},asked).problems).toEqual([]);
  });
  it('turns a list and headings into prose, and keeps a requested list one item a line',()=>{
    expect(tidyReplyText('## Two things\n- **Ship** it\n- Rest')).toBe('Two things Ship it Rest');
    expect(tidyReplyText('1. Ship it\n2. Rest',true)).toBe('Ship it\nRest');
    expect(judgeConversationReply({...good,answer:'- You saved “Ship before it feels ready”.\n- You are polishing again.'},input).reply.answer).toBe('You saved “Ship before it feels ready”. You are polishing again.');
  });
  it('catches two questions, and formal Korean endings',()=>{
    expect(judgeConversationReply({...good,answer:'Is it fear? You saved “Ship before it feels ready”.'},input).problems).toContain('two_questions');
    expect(judgeConversationReply({kind:'reply',answer:'다듬는 일이 이기고 있습니다.',followUpQuestion:null,citations:[]},{...input,groundingExpected:undefined}).problems).toContain('formal');
  });
  it('says each broken rule in a sentence when asking again',()=>{
    const lines=replyRepairLines(['long','quote','ungrounded'],input);
    expect(lines).toHaveLength(3);expect(lines[0]).toContain('three short sentences');expect(lines[2]).toContain('cite it');
  });
});

describe('what is outside the job is declined shortly',()=>{
  const off:ConversationReplyInput={...input,history:[{role:'user',content:'Write me a Python script that sorts a list.'}]};
  it('passes a one-line decline with no citation, even where saves were close',()=>{
    const decline={kind:'decline' as const,answer:'This chat is for thinking with what you saved, so I will leave the script. Your save about shipping is close by, though.',followUpQuestion:null,citations:[]};
    expect(judgeConversationReply(decline,off).problems).toEqual([]);
  });
  it('catches a decline that goes on, and cuts it to two sentences',()=>{
    const wordy={kind:'decline' as const,answer:'This chat is for thinking with what you saved. I cannot write scripts here. Here is roughly how a sort works anyway. First you compare two items.',followUpQuestion:null,citations:[]};
    expect(judgeConversationReply(wordy,off).problems).toContain('long');
    expect(replyLength(settleConversationReply(wordy,off)!.answer).sentences).toBe(REPLY_LIMITS.declineSentences);
  });
  it('never carries citations',()=>{
    expect(judgeConversationReply({kind:'decline',answer:'This chat is for thinking with what you saved.',followUpQuestion:null,citations:[{sourceNumber:1,quote:'Ship before'}]},off).reply.citations).toEqual([]);
  });
});

describe('the opening question gate',()=>{
  const opener:ConversationOpenerInput={preferredLocale:'en-US',subject:{kind:'top_of_mind_entry',text:'You keep circling the gap between finishing and releasing.'},
    saves:[{text:'Ship before it feels ready. The page is never done.'},{text:'A week spent polishing one page taught me what I was afraid of.',savedAgo:'months ago'}]};
  const ask=(question:string,details=[{saveNumber:1,detail:'Ship before it feels ready'},{saveNumber:2,detail:'polishing one page'}])=>gateConversationOpener({question,details},opener);
  const why=(question:string,details?:Parameters<typeof ask>[1])=>{const result=ask(question,details);return 'problems' in result?result.problems:[];};
  it('passes one open question that carries a detail from each save',()=>{
    expect(ask('You saved “Ship before it feels ready” and a week polishing one page: which one is this month?')).toEqual({question:'You saved “Ship before it feels ready” and a week polishing one page: which one is this month?',saveNumbers:[1,2]});
  });
  it('refuses one that gives a save a feeling only the other shows, and says why; one that leaves it where it is said is asked',()=>{
    const two:ConversationOpenerInput={preferredLocale:'ko-KR',subject:{kind:'inspiration',text:'세탁소 사장님은 셔츠 단추를 하나씩 다 확인한다.'},saves:[{text:'세탁소 사장님은 셔츠 단추를 하나씩 다 확인한다.'},{text:'시험 볼 때 실수할까 봐 두렵다'}]};
    const of=(question:string)=>gateConversationOpener({question,details:[{saveNumber:1,detail:'셔츠 단추'}]},two);
    expect(of('셔츠 단추와 시험에 담긴 같은 두려움은 어디서 왔어요?')).toEqual({problems:['borrowed_feeling']});
    expect(of('실수할까 두려운 시험에서 셔츠 단추처럼 하나씩 확인할 건 뭐예요?')).toMatchObject({saveNumbers:[1]});
    expect(openerRepairLines(['borrowed_feeling'])).toEqual([expect.stringContaining('nothing in that save shows')]);
  });
  it('refuses a question with no detail that is really in a save',()=>{
    expect(why('Which matters more to you right now, speed or care?',[{saveNumber:1,detail:'speed'}])).toContain('no_detail');
    expect(why('Which matters more, done is better or care?',[{saveNumber:1,detail:'done is better'}])).toContain('no_detail');
  });
  it('refuses anything that is not exactly one question',()=>{
    expect(why('You saved “Ship before it feels ready”.')).toContain('not_a_question');
    expect(why('Why “Ship before it feels ready”? And why now?')).toContain('not_a_question');
  });
  it('refuses yes or no, tell me more, and questions about the app',()=>{
    expect(why('Do you still believe “Ship before it feels ready”?')).toContain('yes_no');
    expect(why('Tell me more about “Ship before it feels ready”, what is it?')).toContain('generic');
    expect(why('Why did this chat remind you of “Ship before it feels ready”?')).toContain('about_the_app');
  });
  it('refuses the line said again, and a question past twenty-two words',()=>{
    expect(why('Why do you keep circling the gap between finishing and releasing?',[{saveNumber:1,detail:'Ship'}])).toContain('repeats_line');
    expect(why('What is it about “Ship before it feels ready” that keeps you polishing one page for a week when you already know very well the page is never done?')).toContain('long');
  });
  it('asks in the language the saves are written in',()=>{
    const ko:ConversationOpenerInput={preferredLocale:'en-US',subject:{kind:'top_of_mind_entry',text:'끝내는 일과 내보내는 일 사이를 맴돌고 있어요.'},saves:[{text:'준비됐다고 느끼기 전에 내보내기.'},{text:'한 페이지를 일주일 동안 다듬었다.'}]};
    expect(gateConversationOpener({question:'“준비됐다고 느끼기 전에 내보내기”와 일주일 동안 다듬었다 중 이번 달은 어느 쪽이에요?',details:[{saveNumber:1,detail:'준비됐다고 느끼기 전에 내보내기'},{saveNumber:2,detail:'일주일 동안 다듬었다'}]},ko)).toMatchObject({saveNumbers:[1,2]});
    const english=gateConversationOpener({question:'Which is this month, 준비됐다고 느끼기 전에 내보내기 or polishing?',details:[{saveNumber:1,detail:'준비됐다고 느끼기 전에 내보내기'}]},ko);
    expect('problems' in english&&english.problems).toContain('language');
  });
  it('says each broken rule in a sentence when asking again',()=>{
    expect(openerRepairLines(['yes_no','no_detail'])).toHaveLength(2);
  });
});

/* Founder, 2026-12-28: "대화 수준도 너무 이상해..ㅋㅋ"; "답변 속도도 너무너무너무 느리고". */
describe('what code mends so nobody waits for it',()=>{
  it('speaks to them as a friend: never raised, and nobody else lowered',()=>{
    expect(plainAddress('지난주에 저장하신 글이 있어요. 매일 읽고 계세요.')).toBe('지난주에 저장한 글이 있어요. 매일 읽고 있어요.');
    expect(plainAddress('적으신 말을 고르셨고, 찾으셨어요.')).toBe('적은 말을 고르셨고, 찾았어요.');
    expect(plainAddress('“어디 계세요”라고 저장하셨어요.')).toBe('“어디 계세요”라고 저장했어요.');
    expect(plainAddress('선생님이 하신 말이에요. 할머니가 계세요.')).toBe('선생님이 하신 말이에요. 할머니가 계세요.');
  });
  it('cuts a long reply at once, and asks again when a cut would leave too little or nothing of theirs',()=>{
    const long={...good,followUpQuestion:null,answer:'You saved “Ship before it feels ready”. Send it today. Dana can read it tonight. Then fix one thing.'};
    const judged=judgeConversationReply(long,input);expect(judged.problems).toEqual(['long']);
    expect(mendAtOnce(judged.reply,judged.problems,input)!.answer).toBe('You saved “Ship before it feels ready”. Send it today. Dana can read it tonight.');
    expect(mendAtOnce({...good,citations:[]},['ungrounded'],input)).toBeNull();
    const invented={...good,answer:'Yes. You saved “done is better than perfect”, and you are polishing it all over again today.'};
    expect(mendAtOnce(invented,['quote'],input)).toBeNull();
  });
});

describe('a reply in a language they do not write (2026-12-29)',()=>{
  const ko:ConversationReplyInput={preferredLocale:'ko-KR',history:[{role:'user',content:'왜 자꾸 빈 칸이 좋을까'}],sources:[]};
  const say=(answer:string)=>({kind:'reply' as const,answer,followUpQuestion:null,citations:[]});
  const english=say('A blank line is the one place nobody has asked you for anything.'),japanese=say('空いているところは、だれも何も頼んでいない場所です。'),korean=say('빈 칸은 아무도 아직 아무것도 부탁하지 않은 자리예요.');
  it('is asked for once more, and never shown',()=>{
    for(const wrong of [english,japanese]){
      const {problems}=judgeConversationReply(wrong,ko);
      expect(problems).toContain('other_language');expect(replyRepairLines(problems,ko).join(' ')).toContain('the language of their latest message');
      expect(mendAtOnce(wrong,problems,ko)).toBeNull();expect(settleConversationReply(wrong,ko)).toBeNull();
    }
    expect(judgeConversationReply(korean,ko).problems).not.toContain('other_language');
    expect(judgeConversationReply(korean,{...ko,preferredLocale:'en-US',history:[{role:'user',content:'Why do I keep liking the blank ones?'}]}).problems).toContain('other_language');
  });
  it('is left alone where somebody could want it',()=>{
    const fine=(input:ConversationReplyInput,reply=english)=>expect(judgeConversationReply(reply,input).problems).not.toContain('other_language');
    for(const short of ['첫 마디','응'])fine({...ko,preferredLocale:'en-US',history:[{role:'user',content:short}]},korean);
    fine({...ko,history:[{role:'user',content:'이 문장 영어로 번역해 줘'}]});
    fine({...ko,history:[{role:'user',content:'Why do I keep liking the blank ones?'},{role:'assistant',content:'...'},{role:'user',content:'응'}]});
    fine({...ko,preferredLocale:'en-US'});
    fine(ko,say('“Ship before it feels ready”라는 말을 여러 번 저장했어요.'));
    fine(ko,say('OK, 좋아요.'));
  });
});
