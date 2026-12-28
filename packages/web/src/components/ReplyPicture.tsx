import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { askTalkDrawing, fetchTalkDrawing, markTalkDrawingSeen, type ApiConversationMessage, type TalkDrawingLook } from '../lib/api/conversations';
import type { SaveDrawing } from '../lib/api/inspirations';
import { drawable } from '../lib/drawing-layout';
import { t, type SupportedLocale } from '../lib/locales';
import { HomeActionIcon } from './HomeActionIcon';
import { ThoughtDrawing, type DrawnFrom } from './ThoughtDrawing';

/** The pauses between looks after a press. They asked and are waiting for it, so it looks for longer than an opened inspiration does. */
const LOOKS = [700, 700, 900, 1_100, 1_400, 1_600, 1_800, 2_000, 2_500, 3_000, 3_500] as const;
const fits = (drawing: SaveDrawing) => drawable(drawing.spec, new Map(drawing.from.map(row => [row.thing, row.kind])));

/**
 * ═══ SEE IT AS A PICTURE (founder, 2026-12-28) ═══
 *
 * "I feel like Claude does a really good job of using visuals to really help
 * me think better, help me visualize my thoughts, ask the next questions
 * better" and "generated upon demand". One act in words under the newest
 * reply, there only when the server can tell a picture is likely worth it.
 * Pressed, three lights stand in its place, then the picture does.
 *
 * COMPARED at 390x664 (`docs/generation.md`, "A reply, seen as a picture"):
 * a picture WAKA adds by itself lands under someone already reading or typing,
 * and is paid for whether or not anyone looks; typing for it alone leaves
 * nothing on the screen that says it can be done. So it is one press, and typing
 * it does the same without the press.
 *
 * It is the last thing in the talk, so nothing under it can move. When there
 * is no picture it says so once and is gone the next time. `standing`: this
 * is still the newest message; once it is not, only a picture that already
 * stood stays, and one that lands late waits for the next visit.
 */
export function ReplyPicture({ message, locale, standing, live, onOpen, onStands }: {
  message: ApiConversationMessage; locale: SupportedLocale; standing: boolean; /** It arrived while they were here: what they typed for may begin by itself. */ live: boolean;
  onOpen?: (from: DrawnFrom) => void; /** The picture's question while it stands under the newest reply, and whether they have just asked for it. */ onStands: (question: string | null, asked: HTMLElement | null) => void;
}) {
  const { profileId, conversationId, id } = message, wire = message.picture;
  const [read, setRead] = useState<{ phase: 'act' | 'drawing' | 'none' | 'failed' } | { phase: 'ready'; drawing: SaveDrawing } | null>(() => wire?.phase === 'ready' ? wire : null);
  const [asking, setAsking] = useState<'press' | 'typed' | 'look' | null>(() => wire?.phase === 'drawing' ? 'look' : live && wire?.phase === 'offered' && wire.asked ? 'typed' : null);
  const box = useRef<HTMLDivElement>(null), stood = useRef(wire?.phase === 'ready'), tell = useRef(onStands); tell.current = onStands;
  /* It can come to be offered while they are here: the reply lands, then is read again. */
  const typed = live && wire?.phase === 'offered' && wire.asked;
  useEffect(() => { if (typed) setAsking(now => now ?? (read ? null : 'typed')); }, [typed]); // eslint-disable-line react-hooks/exhaustive-deps -- begun once
  useEffect(() => {
    if (!asking) return;
    const controller = new AbortController(), { signal } = controller;
    setRead({ phase: 'drawing' });
    void (async () => {
      const failed = () => ({ phase: 'failed' as const });
      let look: TalkDrawingLook = await (asking === 'look' ? fetchTalkDrawing : askTalkDrawing)(profileId, conversationId, id, signal).catch(failed);
      for (const wait of LOOKS) {
        if (signal.aborted || look.phase !== 'drawing') break;
        await new Promise(resolve => window.setTimeout(resolve, wait));
        if (!signal.aborted) look = await fetchTalkDrawing(profileId, conversationId, id, signal).catch(() => look);
      }
      if (signal.aborted) return;
      setRead(look.phase === 'ready' ? fits(look.drawing) ? look : { phase: 'none' } : { phase: look.phase === 'none' ? 'none' : 'failed' });
      setAsking(null);
    })();
    return () => controller.abort();
  }, [asking, profileId, conversationId, id]);
  const drawing = useMemo(() => read?.phase === 'ready' && fits(read.drawing) ? read.drawing : null, [read]);
  const asked = useRef(false); if (asking) asked.current = true;
  if (drawing && standing) stood.current = true;
  const shown = drawing && stood.current ? drawing : null;
  useLayoutEffect(() => {
    if (!standing) return;
    tell.current(shown?.question ?? null, shown && asked.current ? box.current : null);
    if (shown) asked.current = false;
    return () => tell.current(null, null);
  }, [shown, standing]);
  /* The press takes its own button away: whoever is on a keyboard stays where the picture will stand. */
  if (shown) return <div className="chat-picture" ref={box} tabIndex={-1}><ThoughtDrawing spec={shown.spec} from={shown.from} sentence={shown.sentence} question={null} first={shown.first} onOpen={onOpen}
    onSeen={() => { void markTalkDrawingSeen(profileId, conversationId, id).catch(() => { /* it draws itself once more, nothing worse */ }); }} /></div>;
  if (!standing) return null;
  const say = (key: Parameters<typeof t>[1]) => t(locale, key), phase = read?.phase ?? (wire?.phase === 'offered' ? 'act' : null);
  if (!phase || phase === 'ready') return null;
  return (
    <div className="chat-picture" ref={box} role="status" tabIndex={-1}>
      {phase === 'drawing' ? <span className="chat-picture-wait"><span className="chat-thinking-dots" aria-hidden="true"><i/><i/><i/></span><span className="sr-only">{say('worldChatPictureComing')}</span></span>
        : phase === 'none' ? <p className="chat-picture-none">{say('worldChatPictureNone')}</p>
        : <button type="button" className="chat-picture-ask" onClick={() => { box.current?.focus({ preventScroll: true }); setAsking('press'); }}><HomeActionIcon kind="picture"/>{say(phase === 'failed' ? 'worldChatPictureTrouble' : 'worldChatPictureSee')}</button>}
    </div>
  );
}
