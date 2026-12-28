/**
 * ═══ THE QUESTION IS ASKED FOR AT THE PRESS (founder, 2026-12-27) ═════════
 *
 * "이 내용으로 대화하기 눌렀을때 이건 좀 이상한데?"; earlier, "so slow".
 * Pressing "Chat about this" under the line used to do nothing a server
 * could see until the chat page had opened, mounted, and read two things in
 * turn: the line's binding, then (only after the list of chats had said
 * replies are on) the request that makes the chat and asks for WAKA's
 * question. (Since 2026-12-28 a line needs only its binding; a save with
 * nothing said about it still asks.) Both now leave at the press, one after the other with nothing
 * waited for in between, and the page that opens takes their results
 * instead of asking again.
 *
 * NOTHING NEW IS ASKED OF THE SERVER. These are the same two requests the
 * page made. A server with replies off, or with nothing to ask from,
 * refuses the second exactly as before and no chat is made. A chat already
 * opened from the same line and not yet answered comes back instead of a
 * new one (the server's own rule), so pressing, leaving and pressing again
 * is one chat and one question.
 */
import {openConversationWithQuestion,prepareConversationOpening,type ApiConversation} from './api/conversations';
import {openingJournalNow,type ConversationOpeningView,type OpeningSelection} from './conversation-opening';

interface Ahead{at:number;goesOn:boolean;view:Promise<ConversationOpeningView>;chat:Promise<ApiConversation>}
const held=new Map<string,Ahead>();
/** As long as a line's own page is read before its question is pressed: the page
    asks when it opens (2026-12-28), so the press has nothing left to wait for.
    A line that changed since is refused at the send, as it always was. */
const FRESH_MS=60_000;
const keyOf=(profileId:string,selection:OpeningSelection)=>{const journal=openingJournalNow(selection);return journal?`${profileId}:${journal}:${selection.text}`:null;};

/** Only a save with nothing said about it gets a question (the page's own rule).
    NOT A LINE (founder, 2026-12-28; REPLACES 2026-12-26 "WAKA asks one sharp
    question" for a line): the line is itself what WAKA said, and the person's
    next questions come with it, so nothing is asked for and nothing is waited for. */
export const opensWithQuestion=(view:ConversationOpeningView)=>Boolean(view.available&&view.binding?.kind==='source'&&!view.binding.question&&!view.binding.reaction&&!view.binding.hunch&&view.binding.source.kind==='inspiration');

/** `goesOn`: they pressed for more of what WAKA said ("Tell me more"), so WAKA speaks
    first whatever it stands on. Called by the press itself. Safe to call twice: the second press joins the first. */
export function askAhead(profileId:string,selection:OpeningSelection,goesOn=false){
  const key=keyOf(profileId,selection);if(!key)return;
  const old=held.get(key),standing=old&&Date.now()-old.at<FRESH_MS?old:undefined;
  /* The page's binding does for a press that wants more: only the asking is left. */
  if(standing&&(standing.goesOn||!goesOn))return;
  const view=standing?.view??prepareConversationOpening(profileId,selection);
  const chat=view.then(found=>{if(!goesOn&&!opensWithQuestion(found))throw new Error('No question opens this');return openConversationWithQuestion(profileId,crypto.randomUUID(),{opening:found.binding});});
  /* Nobody may be listening yet; the page reads the refusal when it takes them. */
  view.catch(()=>undefined);chat.catch(()=>undefined);
  held.set(key,{at:standing?.at??Date.now(),view,chat,goesOn});
}
/** The page's side: what the press already asked for, once. */
export function takeAhead(profileId:string,selection:OpeningSelection|undefined){
  const key=selection?keyOf(profileId,selection):null;if(!key)return null;
  const found=held.get(key);if(!found)return null;
  held.delete(key);
  return Date.now()-found.at<FRESH_MS?found:null;
}
/** Tests only. */
export function forgetAhead(){held.clear();}
