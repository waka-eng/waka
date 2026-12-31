import {Fragment,memo,type CSSProperties,type ReactNode} from 'react';
import {writer} from '../lib/answer-typed';
import {textLang} from '../lib/text-lang';

type Say=((text:string)=>ReactNode)|null;
/** Small safe formatting surface: prose, lists, bold and inline code. All
 * source remains React text; model HTML, URLs and scripts are never executed. */
function inline(text:string,say:Say):ReactNode[]{
  const plain=(words:string)=>say?say(words):words;
  return text.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/g).map((part,index)=>part.startsWith('**')&&part.endsWith('**')?<strong key={index}>{plain(part.slice(2,-2))}</strong>:part.startsWith('`')&&part.endsWith('`')?<code key={index}>{plain(part.slice(1,-1))}</code>:<Fragment key={index}>{plain(part)}</Fragment>);
}
/** `comes`: it is being written now (`lib/answer-typed`): the text this is part of, and what of it came before this. `rest`: they
 * pressed on it then, and what was still to come comes at once. */
export const ConversationText=memo(function ConversationText({text,comes}:{text:string;comes?:{whole:string;before:string;still?:boolean;rest?:number|undefined}|undefined}){
  const blocks:ReactNode[]=[];let list:string[]=[];let ordered=false;let lines:string[]=[];
  const voice=comes?writer(comes.whole,comes.still):null,when=(at:number)=>Math.min(at,comes?.rest??at);if(voice&&comes?.before)voice.write(comes.before);
  const say:Say=voice?words=>voice.write(words).map((piece,index)=><span key={index} className="chat-piece" data-at={piece.at} style={{'--at':`${when(piece.at)}ms`} as CSSProperties}>{piece.text}</span>):null;
  /* a mark in front of a line comes with its first words */
  const mark=()=>voice?{className:'chat-piece-mark',style:{'--at':`${when(voice.now())}ms`} as CSSProperties}:{};
  /* its parts are one stop to a reader, as WAKA's lines on home are */
  const line=(text:string)=>voice?<span role="text">{inline(text,say)}</span>:inline(text,say);
  const flushText=()=>{if(lines.length){blocks.push(<p key={`p${blocks.length}`}>{line(lines.join('\n'))}</p>);lines=[];}};
  const flushList=()=>{if(list.length){const items=list.map((row,index)=><li key={index} {...mark()}>{line(row)}</li>);blocks.push(ordered?<ol key={`l${blocks.length}`}>{items}</ol>:<ul key={`l${blocks.length}`}>{items}</ul>);list=[];}};
  for(const line of text.split('\n')){
    const match=line.match(/^\s*(?:([-*])|\d+\.)\s+(.+)$/);
    if(match){flushText();const next=!match[1];if(list.length&&next!==ordered)flushList();ordered=next;list.push(match[2]);}
    else{flushList();if(!line.trim())flushText();else lines.push(line);}
  }
  flushText();flushList();return <div className="chat-message-text" lang={textLang(text)}>{blocks}</div>;
});
