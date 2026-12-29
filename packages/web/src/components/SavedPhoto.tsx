/**
 * ═══ A SAVED PICTURE, SMALL, WHERE A LIST WOULD HAVE SAID "PHOTO" ═════════
 * Founder, 2026-11-12, on "Because you saved these" listing “Photo” and
 * “Photo”, and on the same word down a whole list: "this is so bad". A save
 * that is a picture is shown as that picture. Its bytes come through the
 * owner-checked presigned read (`fetchAttachmentUrl`), as a chat's do; until
 * then, or if the read fails, a quiet tile of the same size holds the place,
 * so a row never jumps when the picture lands.
 */
import { useEffect, useRef, useState } from 'react';
import { type ApiAttachmentSummary } from '../lib/api';
import {ONLY_ORIGINAL,smallOf,useThumbnailStore} from '../lib/thumbnail-reads';
import { HomeActionIcon } from './HomeActionIcon';
import { WANTS_SMALL } from '../lib/api/attachments';
import { inspirationPreview, linkCalls } from '../lib/inspiration-preview';
import { textLang } from '../lib/text-lang';

/** The first picture of a save, if it has one. */
export function firstPhoto(attachments: readonly ApiAttachmentSummary[]): string | null {
  return attachments.find(item => item.type === 'image')?.id ?? null;
}

/** The picture a list row leads with, and the line read off THAT picture
    (code review, 2026-11-28: never a thumbnail beside another picture's
    words). The first picture the list carried a read line for, else the
    first picture with no line. */
export function leadPicture(attachments: readonly ApiAttachmentSummary[]): { id: string; line: string | null } | null {
  const pictures = attachments.filter(item => item.type === 'image');
  const read = pictures.find(item => item.readLine?.trim());
  if (read) return { id: read.id, line: read.readLine!.trim() };
  return pictures[0] ? { id: pictures[0].id, line: null } : null;
}

/** True when a save's preview is only the name of what is attached ("Photo",
    "2 photos"): there are no words of the person's to quote. */
export function onlyAttachments(preview: string, attachments: readonly ApiAttachmentSummary[]): boolean {
  return attachments.length > 0 && preview === inspirationPreview('', [...attachments]);
}

/** `small` where it is drawn small: a list never opens the whole photograph.
    `instead`: what stands in its place until it has landed, and stays when it never does.
    Given wherever the picture stands for the words, which are then said nowhere else
    (2026-12-29: a photo that did not load left a day over an empty place). An address
    pasted beside them is not their words here either. */
export function SavedPhoto({ id: picture, className, small, instead: words }: { id: string; className?: string; small?: boolean; instead?: string }): JSX.Element {
  const id=small?smallOf(picture):picture,instead=words&&linkCalls(words);
  const store=useThumbnailStore(),node=useRef<HTMLSpanElement>(null);
  const [shown,setShown]=useState<{store:typeof store;id:string;url:string|null}|null>(null);
  useEffect(() => {
    if(!store||!node.current)return;
    return store.observe(node.current,id,url=>setShown({store,id,url}));
  }, [id,store]);
  const [landed,setLanded]=useState<string|null>(null);
  const url=shown?.store===store&&shown.id===id?shown.url:null;
  /* Opened so that it may be read, and only then: the same one download draws the tile and makes its small one. */
  const readable=url?.endsWith(WANTS_SMALL)?'anonymous' as const:undefined;
  return <span ref={node} className={`waka-saved-photo${className ? ` ${className}` : ''}`} aria-hidden="true">
    {instead && landed !== id ? <span className="waka-photo-instead" lang={textLang(instead)}>{instead}</span> : null}
    {/* Never `lazy`: the store gives an address only to a tile in sight, and the words
        above it could hold the picture under the edge, so that it never came. */}
    {url === ONLY_ORIGINAL ? instead ? null : <HomeActionIcon kind="photo" className="waka-photo-mark" /> : url ? <img key={readable} crossOrigin={readable} src={readable?url.slice(0,-WANTS_SMALL.length):url} alt="" decoding="async"
      onLoad={event=>{setLanded(id);if(small)store?.loaded(id,event.currentTarget);}} onError={()=>{setLanded(null);store?.invalidate(id);}} /> : null}
  </span>;
}
