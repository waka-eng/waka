/**
 * ═══ THE NOTE BAR — ONE COMPONENT FOR EVERY PLACE YOU WRITE ════════════════
 *
 * The notepad (a new save, with or without a picture) and a chat write into
 * the same bar. Founder, of the chat's box beside the notepad's: "make this
 * bottom for chatting feel EXACTLY like [the notepad's note bar]. use the
 * same code so it looks identical." So both render this, and no stylesheet
 * keeps a second copy of it.
 *
 * ITS ANATOMY (founder, 2026-11-09: "notepad feels so 답답해"): ONE PILL,
 * the home bar's shape. The tools at its start (mic, photo, file), the act at
 * its end (Keep, Send) as a quiet word: dim when there is nothing to act on,
 * full ink when there is, never filled or boxed. Between them, either the one
 * transient state line or, for a caller whose words live IN the bar (a
 * chat), the field itself, one line at rest and growing as it is typed into.
 *
 * The notepad's words are not in it any more: they are written straight on
 * the page, and this pill floats under them, small and centred. So
 * `children` (the field) is optional, and a bar without one is tools only.
 *
 * `above` is for what belongs to the words but is not them (a chat's chips).
 * The field is the caller's own element, so each keeps its keys and handlers.
 */
import { useImperativeHandle, useRef, type ReactNode, type Ref } from 'react';

import { FILE_ACCEPT } from '../lib/api/file-accept';
import { CAMERA_ACCEPT, PHOTO_ACCEPT } from '../lib/inspiration-photo';
import { HomeActionIcon } from './HomeActionIcon';

export function NoteBar(props: {
  /** The field, when the words are typed inside the bar (a chat). */
  children?: ReactNode;
  tools?: ReactNode;
  state?: ReactNode;
  action?: ReactNode;
  above?: ReactNode;
  /** An extra class for a caller's own selectors (never its own look). */
  className?: string;
}): JSX.Element {
  const field = props.children !== undefined && props.children !== null && props.children !== false;
  return (
    <div className={`waka-note-bar${props.className ? ` ${props.className}` : ''}`} data-note-bar="1" data-field={field ? '1' : undefined}>
      {props.above}
      {field && props.state ? <span className="waka-note-bar-state">{props.state}</span> : null}
      {/* WITH A FIELD, THE WORDS GET THE FIRST LINE AND THE TOOLS THE
          SECOND (founder, 2026-11-10, showing a composer with its + and mic
          on a row under the text: "put the logos at the second line"). The
          field is the whole width; mic, photo and file sit under its start,
          Send under its end. */}
      {field ? <span className="waka-note-bar-field">{props.children}</span> : null}
      <div className="waka-note-bar-row">
        <span className="waka-note-bar-tools">{props.tools}</span>
        {field ? null : <span className="waka-note-bar-state">{props.state}</span>}
        {props.action}
      </div>
    </div>
  );
}

/**
 * PHOTO AND FILE, STRAIGHT ON THE BAR — no ＋ menu (founder, 2026-11-05).
 * Each opens its own chooser inside the press (a file input may only be
 * clicked from a person's own gesture); what is chosen goes to the caller,
 * which owns the checks (`inspectInspirationPhoto`, `inspectAttachmentFile`).
 */
export function NoteBarAttach(props: {
  photoLabel: string;
  fileLabel: string;
  /** Optional visible word; otherwise an accessible file icon. */
  fileWord?: string;
  onPhotos: (files: File[]) => void;
  /** Absent: no file press (a surface that takes photos only). */
  onFiles?: (files: File[]) => void;
  disabled?: boolean;
  multiple?: boolean;
  title?: string;
  /** The notepad's camera (2026-11-30): the phone's camera straight into
      the same photo path. Absent: no camera press. */
  cameraLabel?: string;
  /** Extra classes on the camera and file presses (the notepad shows each
      at its own width). */
  cameraClassName?: string;
  fileClassName?: string;
  /** Presses that sit between the photo pair (the notepad's voice, paste). */
  between?: ReactNode;
  /** Opens the same choosers from somewhere else on the page (the "/" menu),
      still inside that press's own gesture. */
  openers?: Ref<{ photos: () => void; files: () => void; camera: () => void }>;
}): JSX.Element {
  const photos = useRef<HTMLInputElement>(null), files = useRef<HTMLInputElement>(null), camera = useRef<HTMLInputElement>(null);
  useImperativeHandle(props.openers, () => ({ photos: () => photos.current?.click(), files: () => files.current?.click(), camera: () => camera.current?.click() }), []);
  const take = (handle?: (picked: File[]) => void) => (event: { target: HTMLInputElement }) => {
    const picked = [...event.target.files ?? []]; event.target.value = '';
    if (picked.length) handle?.(picked);
  };
  return <>
    <button type="button" className="waka-dock-tool" aria-label={props.photoLabel} title={props.title ?? props.photoLabel} disabled={props.disabled}
      onClick={() => photos.current?.click()}><HomeActionIcon kind="photo" /></button>
    {props.cameraLabel ? <button type="button" className={`waka-dock-tool${props.cameraClassName ? ` ${props.cameraClassName}` : ''}`} aria-label={props.cameraLabel} title={props.title ?? props.cameraLabel} disabled={props.disabled}
      onClick={() => camera.current?.click()}><HomeActionIcon kind="camera" /></button> : null}
    {props.between}
    {props.onFiles ? <button type="button" className={`waka-dock-tool${props.fileWord ? " waka-dock-word" : ""}${props.fileClassName ? ` ${props.fileClassName}` : ''}`} aria-label={props.fileLabel} title={props.title ?? props.fileLabel} disabled={props.disabled}
      onClick={() => files.current?.click()}>{props.fileWord ?? <HomeActionIcon kind="file" />}</button> : null}
    <input ref={photos} type="file" hidden multiple={props.multiple} accept={PHOTO_ACCEPT} onChange={take(props.onPhotos)} />
    {props.cameraLabel ? <input ref={camera} type="file" hidden accept={CAMERA_ACCEPT} capture="environment" onChange={take(props.onPhotos)} /> : null}
    {props.onFiles ? <input ref={files} type="file" hidden multiple={props.multiple} accept={FILE_ACCEPT} onChange={take(props.onFiles)} /> : null}
  </>;
}
