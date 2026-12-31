import {useEffect,useRef,useState} from 'react';
import {ApiError} from './api/http';
import {fetchConversation,fetchConversationReply,requestConversationReply,stopConversationReply,type ApiConversation,type ConversationReplyState} from './api/conversations';

/** Another 4xx this many times in a row stops the watch. */
const MAX_CLIENT_ERRORS=2;
/** How long older-than-shown answers may go on before the watch stops: dev's
    ~one-minute poll window, counted in time. */
const MAX_OLDER_MS=60_000;
/** Failed reads (network, timeout, 5xx) in a row before the watch stops, as on dev. */
const MAX_FAILED_READS=2;
/** While a person is most likely watching: a check halfway through each second. */
const EARLY_READS=10;
/** Every read of one watch, early ones included. The same number as before the
    early reads (2026-12-28): they are paid for by the last half minute, when
    few are still looking. Failed/older observations also consume it. */
const MAX_STATUS_READS=36;
const REGULAR_READS=MAX_STATUS_READS-EARLY_READS;
/** To the next regular read: each second for ten, every other second to half a minute, then every six. */
const nextRead=(polls:number)=>polls<=10?1000:polls<=20?2000:6000;
/** A status read slower than this leaves no room for one more before the next. */
const QUICK_READ_MS=450;

/** Why a reply ended that WAKA can simply write again: the writer did not
    answer, a save changed while it was being written (they had just saved
    something), its run was cut off, or the hour was full and has room now. A
    code that is not here is one that asking again would only repeat. */
const WRITTEN_AGAIN:ReadonlyArray<string|null>=['provider_failed','memory_changed','outcome_unknown','publication_unconfirmed','budget',null];
/** A breath before it is asked for again. */
const AGAIN_MS=4_000;

/** Reads resume work; only an explicit stop mutates it, and a reply that ended
    with nothing written is asked for once more (`again`, 2026-12-29). */
export function useConversationReply(profileId:string,id:string|null,enabled:boolean,revision:number,onConversation:(row:ApiConversation)=>void,messageWindowStart?:number){
  const [stored,setStored]=useState<ConversationReplyState|null>(null),[serial,setSerial]=useState(0),[waiting,setWaiting]=useState(false),[error,setError]=useState(false),[busy,setBusy]=useState(false),[byItself,setByItself]=useState(false);
  /* ONLY A 404 OR 410 ENDS THE WATCH ('gone': the conversation or its reply no
     longer exists), so the panel says so, offers a reload and frees Send. */
  const [terminal,setTerminal]=useState<'gone'|null>(null);
  /* A server answering with a state OLDER than the one on screen (a lagging
     replica, a cache) is not an answer either way: the reply is still
     unconfirmed, Send stays off, and the watch keeps asking with backoff
     while the panel says it is still waiting. */
  const [behind,setBehind]=useState(false);
  /* A 401 stops the watch without ending it: "could not check", not
     "trying again", until Check again (or the session-expired door). */
  const [stopped,setStopped]=useState(false);
  /* The watch ended with nobody at fault: its minute ran out, or the network or
     the server was in trouble. Worth a look now and then (`glance`); a refusal
     (a 4xx, a session that ended) is not. */
  const [unheard,setUnheard]=useState(false);
  const deliver=useRef(onConversation);deliver.current=onConversation;
  const alive=useRef(true),mutation=useRef<AbortController|null>(null);
  const delivered=useRef('');
  const state=stored?.profileId===profileId&&stored.conversationId===id&&stored.revision>=revision?stored:null;
  /* ═══ ASKED FOR ONCE MORE BEFORE ANYONE IS TOLD (2026-12-29) ═══ A save
     landing while WAKA wrote ended the reply with nothing under the message
     and nothing said, for good; a writer that did not answer said so at the
     first try. Once for each message, quietly, while the lights go on: the
     server still counts every try against the message and the hour. A full
     hour (`retryAfter`) is looked at again when it has passed. ONCE FOR THE
     MESSAGE, not once for each time the chat is opened: kept here alone, a
     refused reply was asked for again at every opening and "WAKA is writing"
     stood over a message that had already failed, so the server says how often
     it was asked for (`tries`). */
  const triedAgain=useRef(new Set<string>());
  const ended=Boolean(enabled&&state?.messageId&&state.requestId&&(state.phase==='failed'||state.phase==='stale'));
  const again=Boolean(ended&&!state?.needsYes&&state?.canRetry&&(state.tries??0)<2&&WRITTEN_AGAIN.includes(state.failureCode)&&!triedAgain.current.has(state.messageId!));
  /* When answers began coming back older than the screen. Counted in TIME
     (about dev's one-minute window) and kept across focus/visibility
     re-reads, so returning to the tab cannot extend the wait for ever; only
     a current answer, a person's own Check again, or another conversation
     resets it. */
  const olderSince=useRef<number|null>(null);
  /* A person's Check again: a fresh start, including the older-state clock. */
  const check=()=>{olderSince.current=null;setSerial(value=>value+1);};
  /* A focus/visibility re-read: asks again without resetting the clock. */
  const resumeRead=()=>setSerial(value=>value+1);
  useEffect(()=>{alive.current=true;mutation.current=null;setBusy(false);olderSince.current=null;return()=>{alive.current=false;mutation.current?.abort();};},[profileId,id]);
  useEffect(()=>{
    if(!id||!enabled)return;const controller=new AbortController();let timer:number|undefined,polls=0,reads=0,failures=0,older=0,clientErrors=0,regularAt=0,landed=0;
    setWaiting(false);setError(false);setTerminal(null);setBehind(false);setStopped(false);setUnheard(false);
    const read=async(early=false)=>{
      if(controller.signal.aborted||document.hidden)return;
      if(reads>=MAX_STATUS_READS){setWaiting(true);setUnheard(true);return;}reads++;
      const started=performance.now(),request=new AbortController(),abort=()=>request.abort();let earlyDeadline=false,expireEarly:(()=>void)|undefined;
      const earlyExpiry=early?new Promise<never>((_resolve,reject)=>{expireEarly=()=>reject(new Error('Optional probe elapsed'));}):null;
      const withinProbe=<T,>(promise:Promise<T>)=>earlyExpiry?Promise.race([promise,earlyExpiry]):promise;
      const regular=()=>{const remaining=regularAt-performance.now();if(remaining<=0)void read();else timer=window.setTimeout(()=>void read(),remaining);};
      controller.signal.addEventListener('abort',abort,{once:true});
      /* An optional read must never occupy the next regular read's slot.
         Cancel it at that slot, retaining the normal failure policy for
         genuine failed reads. Race the deadline too: a transport ignoring
         abort cannot hold the regular read or later deliver its old result.
         Cancellation does not prove the server has finished its work. */
      const at=landed,overtaken=()=>landed!==at;let found=false,passed=false;
      const deadline=window.setTimeout(()=>{if(found){passed=true;void read();return;}earlyDeadline=early;abort();expireEarly?.();},early?Math.max(0,regularAt-started):15000);
      try{
        const {conversation:along,...next}=await withinProbe(early?fetchConversationReply(profileId,id,request.signal):fetchConversationReply(profileId,id,request.signal,{revision,...(messageWindowStart!==undefined?{from:messageWindowStart}:{})}));if(controller.signal.aborted)return;
        if(earlyDeadline){regular();return;}
        if(next.revision<revision)throw new Error('Older reply state');
        const refreshKey=`${profileId}:${id}:${serial}:${next.revision}`;
        if(next.revision>revision||(next.phase==='stale'||serial>0&&next.phase==='ready')&&delivered.current!==refreshKey){
          /* The chat comes with the news of it; asked for by itself only when it
             did not. AN EARLY CHECK THAT FINDS THE REPLY IS NOT OPTIONAL ANY MORE
             (2026-12-28: "답변 속도도 너무너무너무 느리고"): cut off at the next
             read's slot, the news was thrown away and asked for again. The next
             read still starts on time; whichever brings the chat first is
             shown, and the other is let go. */
          found=early;
          const conversation=along??await (messageWindowStart!==undefined?fetchConversation(profileId,id,request.signal,messageWindowStart):fetchConversation(profileId,id,request.signal));if(controller.signal.aborted||overtaken())return;
          if(conversation.revision<next.revision)throw new Error('Older conversation');delivered.current=refreshKey;deliver.current(conversation);landed++;
        }
        /* THE REPLY STATE LANDS ONLY WITH ITS CONVERSATION. Stored before the
           conversation read confirmed the same revision, an 'Older
           conversation' left a "ready" state on screen over messages that
           did not have the reply yet — and Send came back too early. */
        setStored(next);setError(false);failures=0;clientErrors=0;
        older=0;olderSince.current=null;setBehind(false);
        if(['pending','running'].includes(next.phase)&&!next.needsYes){
          /* The pending watch is a minute long, as it was, in as many reads.
             A half-second check between the first ten shows a written reply
             up to half a second sooner. It was one check, and only when a read
             took under 250ms, which a read from Korea seldom does. Still
             skipped when the last read was slow: no contention is added to an
             already slow read path. */
          if(early){if(!passed)regular();}
          else if(++polls<REGULAR_READS&&reads<MAX_STATUS_READS){
            const delay=nextRead(polls);regularAt=performance.now()+delay;
            const earlyCheck=polls<=EARLY_READS&&performance.now()-started<=QUICK_READ_MS;
            timer=window.setTimeout(()=>void read(earlyCheck),earlyCheck?500:delay);
          }else{setWaiting(true);setUnheard(true);}
        }
      }catch(reason){
        if(controller.signal.aborted||passed||overtaken())return;
        if(earlyDeadline){regular();return;}
        /* 404 and 410 mean the reply is gone: terminal. A 401 belongs to the
           session-expired flow (the transport has already raised it): stop
           asking, show nothing of our own, and Send stays off with the reply
           unconfirmed. Any other 4xx is an error, not an answer: it says so
           at once (with Check again) and keeps to the retry path below. */
        if(reason instanceof ApiError&&(reason.status===404||reason.status===410)){setError(false);setTerminal('gone');return;}
        /* 401: the session-expired flow takes over when the session really
           ended; this stops asking but still says it could not check (with
           Check again), so a 401 that brings no door is never silence. */
        if(reason instanceof ApiError&&reason.status===401){setError(true);setStopped(true);return;}
        /* The extra probe is advisory. A transient/older observation must
           not move the regular check or consume its failure/backoff history.
           Explicit session/gone responses above still end or stop the watch. */
        if(early){regular();return;}
        /* BOUNDED, LIKE THE OLD WINDOW. Another 4xx twice in a row, or an
           older-than-shown answer for as many reads as the ~one-minute poll
           window allows, stops the watch: "could not check", Check again,
           Send still off. Neither repeats forever. */
        if(reason instanceof ApiError&&reason.status>=400&&reason.status<500&&reason.status!==408&&reason.status!==429){
          clientErrors+=1;setError(true);
          if(clientErrors>=MAX_CLIENT_ERRORS){setBehind(false);setStopped(true);return;}
          timer=window.setTimeout(()=>void read(),1000);return;
        }
        if(reason instanceof Error&&(reason.message==='Older reply state'||reason.message==='Older conversation')){
          older+=1;
          olderSince.current??=Date.now();
          if(Date.now()-olderSince.current>=MAX_OLDER_MS){setBehind(false);setError(true);setStopped(true);return;}
          if(older>=2)setBehind(true);
          timer=window.setTimeout(()=>void read(),Math.min(15000,1000*2**(older-1)));return;
        }
        /* A FAILED READ IS NOT AN ANSWER — and, as on dev, two in a row (a
           dead connection, a timeout, a 5xx) stop the watch: it says it could
           not check, with Check again, and the reply stays unconfirmed (Send
           off). The first failure is retried once, quietly. */
        if(!controller.signal.aborted){
          failures+=1;
          if(failures>=MAX_FAILED_READS){setBehind(false);setError(true);setStopped(true);setUnheard(true);return;}
          timer=window.setTimeout(()=>void read(),1000);
        }
      }
      finally{window.clearTimeout(deadline);controller.signal.removeEventListener('abort',abort);}
    };void read();return()=>{controller.abort();window.clearTimeout(timer);};
  },[profileId,id,enabled,revision,serial,messageWindowStart]);
  /* A phone whose network comes back asks again by itself: two failed reads had stopped the watch until a press (2026-12-28). */
  useEffect(()=>{const resume=()=>{if(!document.hidden)resumeRead();};window.addEventListener('focus',resume);window.addEventListener('online',resume);document.addEventListener('visibilitychange',resume);return()=>{window.removeEventListener('focus',resume);window.removeEventListener('online',resume);document.removeEventListener('visibilitychange',resume);};},[]);
  const retry=async()=>{
    if(!id||!state||busy||mutation.current||!enabled||!['failed','stale'].includes(state.phase)||!state.canRetry||!state.messageId||!state.requestId)return;
    const controller=new AbortController();mutation.current=controller;
    const deadline=window.setTimeout(()=>controller.abort(),15000);setBusy(true);setError(false);
    try {
      const next=await requestConversationReply(profileId,id,state.messageId,state.requestId,controller.signal);
      if(alive.current&&mutation.current===controller&&!controller.signal.aborted)setStored(next);
    } catch {if(alive.current&&mutation.current===controller)setError(true);}
    finally {
      window.clearTimeout(deadline);
      if(alive.current&&mutation.current===controller){mutation.current=null;setBusy(false);check();}
    }
  };
  const act=useRef({retry,check});act.current={retry,check};
  const limitedUntil=ended?state?.retryAfter??null:null;
  /* "Yours comes by itself" is said only of one that will be. */
  const comes=Boolean(limitedUntil&&(state?.tries??0)<2&&WRITTEN_AGAIN.includes(state!.failureCode));
  useEffect(()=>{
    if(!again&&!limitedUntil)return;
    const messageId=state!.messageId!;
    /* The wait that ran out is not a try: what it was waiting for may go now. */
    const run=again?()=>{triedAgain.current.add(messageId);setByItself(true);void act.current.retry().finally(()=>{if(alive.current)setByItself(false);});}:()=>{triedAgain.current.delete(messageId);act.current.check();};
    const timer=window.setTimeout(run,again?AGAIN_MS:Math.max(AGAIN_MS,Date.parse(limitedUntil!)-Date.now()+1000));
    return()=>window.clearTimeout(timer);
  },[again,limitedUntil,state?.requestId]); // eslint-disable-line react-hooks/exhaustive-deps
  /** One look, changing nothing unless the answer has moved on: for a watch
      that has ended while somebody may still be there. */
  const glance=async()=>{
    if(!id||!enabled)return;
    const next=await fetchConversationReply(profileId,id,AbortSignal.timeout(15000));
    if(alive.current&&(error||next.revision>revision||!['pending','running'].includes(next.phase)))resumeRead();
  };
  const stop=async()=>{
    if(!id||!state||busy||mutation.current||!enabled||!state.requestId)return;
    const controller=new AbortController();mutation.current=controller;const deadline=window.setTimeout(()=>controller.abort(),15000);setBusy(true);setError(false);
    try{
      const next=await stopConversationReply(profileId,id,state.requestId,controller.signal);
      if(alive.current&&mutation.current===controller&&!controller.signal.aborted)setStored(next);
    }catch{if(alive.current&&mutation.current===controller)setError(true);}
    finally{window.clearTimeout(deadline);if(alive.current&&mutation.current===controller){mutation.current=null;setBusy(false);check();}}
  };
  /* ...and while it is being asked for: the failure flashed up for the length of that request. */
  return {state,waiting,error,terminal,behind,stopped,unheard,busy,again:again||byItself,comes,glance,check,stop,retry};
}
