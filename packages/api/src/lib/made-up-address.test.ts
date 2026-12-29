/** AN ADDRESS NOBODY GAVE IT (2026-12-28).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Every gate here is pure, and
 * the words, the people and the sites are invented. */
import {describe,expect,it} from 'vitest';
import {addressesIn,madeUpAddress} from './made-up-address.js';
import {gateConversationOpener,judgeConversationReply,mendAtOnce,replySentences,settleConversationReply} from './conversation-reply-gates.js';
import {gateNextAsks,gateOpeningAsks} from './chat-opening-gates.js';
import {lineBarIssue} from './line-bar.js';
import {gateSaveReactionAsk,judgeSaveReaction} from './save-reaction-gates.js';
import type {ConversationReplyInput} from './model-provider.js';

const input:ConversationReplyInput={preferredLocale:'ko-KR',history:[{role:'user',content:'빵 굽는 법은 어디서 배우면 좋아요?'}],
  sources:[{kind:'inspiration',text:'새벽 빵집 앞에서 반죽 냄새를 맡았다 https://bread.example.com/dawn',truncated:false}]};
const reply=(answer:string,followUpQuestion:string|null=null)=>({kind:'reply' as const,answer,followUpQuestion,citations:[{sourceNumber:1,quote:'반죽 냄새'}]});

describe('what an address is',()=>{
  it('finds a scheme, www, a bare name and a mail address, and leaves the particle and the stop out',()=>{
    expect(addressesIn('https://a.example/read?x=1에서 보고, www.b.example. 아니면 loaf.co.kr/start를 열어요. 문의는 hi@loaf.example!')).toEqual(['https://a.example/read?x=1','www.b.example','loaf.co.kr/start','hi@loaf.example']);
  });
  it('is not a decimal, a version, an ending or an ordinary sentence',()=>{
    expect(addressesIn('3.5시간 뒤에 봐요.그리고 v1.2와 Node.js, e.g. this one. Go.now')).toEqual([]);
  });
  it('is the same one with or without its scheme, www and last slash, and not for a longer path',()=>{
    expect(madeUpAddress('bread.example.com/dawn/ 에 있어요',['https://www.bread.example.com/dawn'])).toBe(false);
    expect(madeUpAddress('https://bread.example.com/dawn/oven',['https://bread.example.com/dawn'])).toBe(true);
    expect(madeUpAddress('https://bread.example.com',['https://bread.example.com/dawn'])).toBe(true);
  });
});
describe('a reply',()=>{
  const made='새벽 반죽 냄새 앞에 멈춘 사람이면 굽는 쪽이 맞아요. 자세한 건 https://learn-bread.example/start.html?a=1 에 있어요. 토요일 새벽에 한 번 물어봐도 돼요.';
  it('loses the sentence with an address it made up, at once and whole, and keeps the rest',()=>{
    const {problems}=judgeConversationReply(reply(made),input);expect(problems).toContain('address');
    expect(mendAtOnce(reply(made),problems,input)?.answer).toBe('새벽 반죽 냄새 앞에 멈춘 사람이면 굽는 쪽이 맞아요. 토요일 새벽에 한 번 물어봐도 돼요.');
  });
  it('is no reply when that is all it was, and loses a question that carries one',()=>{
    expect(settleConversationReply(reply('learn-bread.com 에 다 있어요.'),input)).toBeNull();
    expect(settleConversationReply(reply('굽는 쪽이 맞아요.','www.oven.example 은 봤어요?'),input)).toMatchObject({answer:'굽는 쪽이 맞아요.',followUpQuestion:null});
  });
  it('may say again one the person sent or saved, and an address is one sentence, never three',()=>{
    const sent={...input,history:[{role:'user' as const,content:'https://oven.example/a.b.c 이거 봤어요?'}]};
    expect(judgeConversationReply(reply('oven.example/a.b.c 는 온도 얘기가 반이에요.'),sent).problems).not.toContain('address');
    expect(judgeConversationReply(reply('https://bread.example.com/dawn 그 빵집이요.'),input).problems).not.toContain('address');
    expect(replySentences('https://oven.example/a.b.c 는 온도 얘기예요. 그게 반이에요.')).toEqual(['https://oven.example/a.b.c 는 온도 얘기예요.','그게 반이에요.']);
  });
});
describe('everything else it writes',()=>{
  it('no question a person may press carries one',()=>{
    expect(gateNextAsks(['loaf.com 말고 어디서 배워요?','오븐 없이도 돼요?'],{answer:'굽는 쪽이 맞아요.',followUpQuestion:null},[])).toEqual(['오븐 없이도 돼요?']);
    expect(gateOpeningAsks(['loaf.com 은 어때요?','오븐 없이도 돼요?'],'새벽 반죽 냄새가 먼저였어요.')).toBeNull();
  });
  it('nor the question it opens with',()=>{
    const gate=(question:string)=>gateConversationOpener({question,details:[{saveNumber:1,detail:'반죽 냄새'}]} as never,{preferredLocale:'ko-KR',subject:{kind:'inspiration',text:'새벽 반죽 냄새를 맡았다'},saves:[{text:'새벽 반죽 냄새를 맡았다'}]} as never);
    expect(gate('반죽 냄새 앞에서 뭐가 멈추게 했어요?')).not.toHaveProperty('problems');expect(gate('반죽 냄새는 loaf.com 의 어디가 달라요?')).toEqual({problems:['address']});
  });
  it('nor a line, nor what it says of an inspiration, nor the question under that',()=>{
    const save={id:'a',texts:['새벽 빵집 앞에서 반죽 냄새를 맡았다 bread.example.com']};
    expect(lineBarIssue('반죽 냄새는 loaf.com 보다 새벽에 먼저 와요.',[save])).toBe('made_up_address');expect(lineBarIssue('반죽 냄새는 bread.example.com 보다 새벽에 먼저 와요.',[save])).not.toBe('made_up_address');
    const context={ground:save.texts[0]!,recent:[],preferredLocale:'ko-KR'} as never;
    expect(judgeSaveReaction({line:'반죽 냄새는 loaf.com 에도 있어요.',anchor:'반죽 냄새',connectsTo:[]},context)).toEqual({refused:'banned_word'});
    expect(gateSaveReactionAsk({question:'반죽 냄새는 어느 쪽이에요?',options:['loaf.com','새벽 공기']},{ground:save.texts[0]!,line:'반죽 냄새가 먼저 왔어요.'})).toBeNull();
    expect(gateSaveReactionAsk({question:'반죽 냄새는 어느 쪽이에요?',options:['따뜻함','새벽 공기']},{ground:save.texts[0]!,line:'반죽 냄새가 먼저 왔어요.'})).not.toBeNull();
  });
});
