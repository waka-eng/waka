import {Fragment,memo,type CSSProperties,type ReactNode} from 'react';
import {sayer} from '../lib/answer-comes';
import {textLang} from '../lib/text-lang';

type Say=((text:string)=>ReactNode)|null;
/** Small safe formatting surface: prose, lists, bold and inline code. All
 * source remains React text; model HTML, URLs and scripts are never executed. */
function inline(text:string,say:Say):ReactNode[]{
  const plain=(words:string)=>say?say(words):words;
  return text.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g).map((part,index)=>part.startsWith('**')&&part.endsWith('**')?<strong key={index}>{plain(part.slice(2,-2))}</strong>:part.startsWith('`')&&part.endsWith('`')?<code key={index}>{plain(part.slice(1,-1))}</code>:<Fragment key={index}>{plain(part)}</Fragment>);
}
/** `comes`: it is being said now (`lib/answer-comes`): the text this is part of, and what of it was said before this. */
export const ConversationText=memo(function ConversationText({text,comes}:{text:string;comes?:{whole:string;before:string}|undefined}){
  const blocks:ReactNode[]=[];let list:string[]=[];let ordered=false;let lines:string[]=[];
  const voice=comes?sayer(comes.whole):null;if(voice&&comes?.before)voice.say(comes.before);
  const say:Say=voice?words=>voice.say(words).map((piece,index)=><span key={index} className="chat-piece" data-at={piece.at} style={{'--at':`${piece.at}ms`} as CSSProperties}>{piece.text}</span>):null;
  /* a mark in front of a line comes with its first words */
  const mark=()=>voice?{className:'chat-piece-mark',style:{'--at':`${voice.now()}ms`} as CSSProperties}:{};
  const flushText=()=>{if(lines.length){blocks.push(<p key={`p${blocks.length}`}>{inline(lines.join('\n'),say)}</p>);lines=[];}};
  const flushList=()=>{if(list.length){const items=list.map((row,index)=><li key={index} {...mark()}>{inline(row,say)}</li>);blocks.push(ordered?<ol key={`l${blocks.length}`}>{items}</ol>:<ul key={`l${blocks.length}`}>{items}</ul>);list=[];}};
  for(const line of text.split('\n')){
    const match=line.match(/^\s*(?:([-*])|\d+\.)\s+(.+)$/);
    if(match){flushText();const next=!match[1];if(list.length&&next!==ordered)flushList();ordered=next;list.push(match[2]);}
    else{flushList();if(!line.trim())flushText();else lines.push(line);}
  }
  flushText();flushList();return <div className="chat-message-text" lang={textLang(text)}>{blocks}</div>;
});
