import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../lib/api/http';
import { readInspirationRelevance, reviewInspiration, type InspirationRelevance, type RelevanceChoice } from '../lib/api/inspiration-relevance';
import { t, type SupportedLocale } from '../lib/locales';
import { dateStamp } from '../lib/words';
import { createPortal } from 'react-dom';
import { ClaimSlip } from './ClaimSlip';
import { DialogSurface } from './DialogSurface';
import { GroundSaves } from './GroundSaves';
import { SavedPhoto } from './SavedPhoto';
import { SurfaceHeader } from './SurfaceHeader';

/** A check of the original, visually and semantically separate from a signal verdict. */
export function InspirationReviewCard({item:initial,profileId,locale,later,before,onDone,onChanged,onChat}: {
  item:InspirationRelevance;profileId:string;locale:SupportedLocale;
  /** "Later", the quiet last answer in the bubble's foot. */
  later?:{label:string;onLater:()=>void};
  /** The creature's reply to the answer before this one. */
  before?:string;
  onDone:()=>void;onChanged:(choice:RelevanceChoice)=>void | Promise<void>;
  /** "Chat about this": a chat that opens on this same question, the
      inspiration quoted (founder, 2026-11-12). */
  onChat:(question:string,text:string)=>void;
}) {
  const [item,setItem]=useState(initial),[busy,setBusy]=useState(false),[changed,setChanged]=useState(false),[failed,setFailed]=useState(false);
  /* ═══ A TAP READS IT WHOLE, OVER THE REVIEW (founder, 2026-11-12) ═══════
     "It needs to open without disturbing the workflow and be easily
     closeable." A tap on the card lays the whole inspiration on a page over
     it; "<" (or Escape) puts it away onto the same card, and its own foot
     answers Not really or Yes. */
  const [reading,setReading]=useState(false);
  /* ESCAPE PUTS IT AWAY WHEREVER FOCUS IS (code review, 2026-11-12): Home
     steps aside while the reader is up, so the reader answers Escape itself,
     not only from inside its own page. */
  useEffect(()=>{
    if(!reading)return;
    const away=(event:KeyboardEvent)=>{if(event.key==='Escape'&&!event.defaultPrevented){event.preventDefault();setReading(false);}};
    document.addEventListener('keydown',away);
    return()=>document.removeEventListener('keydown',away);
  },[reading]);
  const stopSlip=(event:{stopPropagation:()=>void})=>event.stopPropagation();
  const saving=useRef(false),intent=useRef<{choice:RelevanceChoice;id:string}|null>(null);
  const alive=useRef(true);
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  // Parent keys this component to the profile and source; late replies cannot advance another card.
  const say=(key:Parameters<typeof t>[1])=>t(locale,key);
  /* A picture save shows the picture; its file name is not words of theirs,
     so it is only spoken to a screen reader. A chat still quotes what the
     server binds the opening to. */
  const photo=item.photoId??null;
  const quoted=item.text||item.attachmentLabel||say('worldSavedWord');
  const words=photo?item.text:quoted;
  /* Beside a picture only a link's title is shown; a file's name never is. */
  const label=item.attachmentLabel&&(photo?item.labelType==='link':!!item.text)?item.attachmentLabel:null;
  const spoken=photo?<span className="sr-only">{say('worldPhotoSpoken')}</span>:null;
  const when=dateStamp(new Date(item.createdAt).getTime(),locale);
  async function answer(choice:RelevanceChoice){
    if(saving.current||changed)return false;
    saving.current=true;setBusy(true);setFailed(false);
    if(intent.current?.choice!==choice)intent.current={choice,id:crypto.randomUUID()};
    /* THE ANSWER IS THE SERVER'S, NOT THE CARD'S MOUNT (code review,
       2026-11-29): an answer that lands after the card was taken away (Yes,
       then Later inside the leave trip) still resolves true, so the slip
       finishes the card's advance and it is not asked again. The creature's
       reply is only said while the card is still up. */
    let saved=false;
    try { await reviewInspiration(item,profileId,choice,intent.current.id);saved=true;if(alive.current && choice!=='later')await onChanged(choice);return true; }
    catch(error){if(saved)return true;if(!alive.current)return false;setFailed(true);if(error instanceof ApiError&&error.status===409)setChanged(true);return false;}
    finally{saving.current=false;if(alive.current)setBusy(false);}
  }
  const ask=say('worldInspirationReviewQuestion');
  return <ClaimSlip id={`${item.id}:${item.reviewVersion}:${item.sourceRevision}`} tone="reading" label={ask} later={later} before={before}
    labelKeep={say('worldInspirationStillRelevant')} labelNot={say('worldInspirationNotRelevant')}
    savingLabel={say('worldReviewAnswerSaving')}
    onAnswer={choice=>answer(choice==='keep'?'relevant':'not_relevant')} onLeft={onDone}
    /* ═══ ONE BUBBLE: THE QUESTION, THE SAVE, THE ANSWERS (2026-12-27) ═══
       The creature asks in its bubble (founder, 2026-11-29), and the save it
       asks about stands under the question IN that bubble, as a save stands
       under a top of mind line: the one save card, its words or its
       picture. A press on it (or Enter) reads it whole over the review; the
       answers are the bubble's foot. REPLACES the dark slip under the
       creature, its date line and the round "Chat about this" between the
       answers: the date is the reader's title, and the chat door is in the
       reader's foot (Law 5, 2026-12-27). */
    onOpen={changed?undefined:()=>setReading(true)}>
    <span className="jar-char-bubble-reading jar-pick-ask" role="status">{ask}</span>
    <span className="jar-pick-statement waka-inspiration-review-text">
      <GroundSaves saves={[{id:item.id,words:words||label||'',photoId:photo}]} locale={locale} whole={!!photo&&!words}
        onOpen={changed?undefined:()=>setReading(true)}/>
    </span>
    {label&&words&&label!==words?<span className="jar-char-bubble-of jar-pick-source">{label}</span>:null}
    {changed?<button type="button" className="waka-inspiration-review-action" disabled={busy} onClick={()=>{
      setBusy(true);void readInspirationRelevance(item.id,profileId).then(fresh=>{if(!alive.current)return;setItem(fresh);setChanged(false);setFailed(false);intent.current=null;}).catch(()=>{if(alive.current)setFailed(true);}).finally(()=>{if(alive.current)setBusy(false);});
    }}>{say('worldInspirationReviewReload')}</button>:null}
    {reading?createPortal(<DialogSurface className="waka-review-reader" modal={false} aria-label={say('worldInspirationReviewQuestion')} onClose={()=>setReading(false)}
      /* Portalled, but still the slip's React child: a drag or a text
         selection here must never reach the slip and answer the card (code
         review, 2026-11-12). */
      onPointerDown={stopSlip} onPointerMove={stopSlip} onPointerUp={stopSlip} onPointerCancel={stopSlip}>
      <SurfaceHeader locale={locale} back={{kind:'back',onBack:()=>setReading(false)}} title={when}/>
      <div className="waka-review-reader-page">
        {photo?<SavedPhoto id={photo} className="waka-review-photo waka-review-photo--whole"/>:null}{spoken}
        {words?<p className="waka-review-reader-text">{words}</p>:null}
        {label?<p className="jar-pick-source">{label}</p>:null}
      </div>
      <div className="waka-review-reader-foot">
        <p className="waka-review-reader-ask">{say('worldInspirationReviewQuestion')}</p>
        {/* The same question, the same answers in the same order as the
            bubble's foot: the yes in full ink, the others quiet words. */}
        <p className="waka-ask-acts">
          <button type="button" className="waka-ask-act jar-pick-act jar-pick-act--keep" disabled={busy||changed} onClick={()=>{void answer('relevant').then(ok=>{if(ok&&alive.current){setReading(false);onDone();}});}}>{say('worldInspirationStillRelevant')}</button>
          <button type="button" className="waka-ask-act waka-ask-act--quiet jar-pick-act jar-pick-act--not" disabled={busy||changed} onClick={()=>{void answer('not_relevant').then(ok=>{if(ok&&alive.current){setReading(false);onDone();}});}}>{say('worldInspirationNotRelevant')}</button>
          <button type="button" className="waka-ask-act waka-ask-act--quiet jar-pick-act jar-pick-act--chat" disabled={busy} onClick={()=>onChat(say('worldInspirationReviewQuestion'),quoted)}>{say('worldTalkAboutThis')}</button>
        </p>
        {failed?<p className="waka-ask-failed" role="alert">{say(changed?'worldInspirationReviewChanged':'worldReviewAnswerFailed')}</p>:null}
      </div>
    </DialogSurface>,document.body):null}
    {failed&&!reading?<span className="waka-ask-failed" role="alert">{say(changed?'worldInspirationReviewChanged':'worldReviewAnswerFailed')}</span>:null}
  </ClaimSlip>;
}
