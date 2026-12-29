/**
 * ═══ THE PICTURE WITH THEIR OWN WORDS IN IT (founder, 2026-12-29) ═════════
 *
 * "when taking capture to share boradly, i want to help user 꾸며 their image
 * to insert actual phases from their inspirations", and "WAKA arranges, I drag".
 *
 * WAKA comes up inside a photo of theirs holding a line of theirs, and the
 * photo turns to night round its light. It is whole at once: they can send it
 * as it comes. Another line, another photo, or drag WAKA. With no photo it is
 * home, with up to three lines standing in WAKA's light; there one line can be
 * pressed, to change it or take it off.
 *
 * Chosen out of eight ways drawn and tried on a white beach, a face, two words,
 * a long line and no photo at all (docs/six-laws.md).
 *
 * What is on screen is the file. Nothing is sent anywhere until they send it.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { FACE } from '../lib/face';
import { LEAST_WIDE, type HomePicture } from '../lib/home-picture';
import { t, type SupportedLocale } from '../lib/locales';
import { cardOf, heldBox, heldFirst, heldWithin, groundOf, measureWith, paintHome, paintPhoto, photoSheet, TALL, WIDE, type Card, type Ground as PhotoGround } from '../lib/phrase-paint';
import { arrange, nearest, place, type Placed, type Scene } from '../lib/phrase-places';
import { drawable, openPhoto, type OwnPhrase, type PhraseReader } from '../lib/phrase-reads';

const MOST = 3, STEP = 8, SCALE = LEAST_WIDE / WIDE;
const COMES_MS = 520, GOES_MS = 200, NIGHT_MS = 600, QUIET_MS = 160, LETTERS_BY_MS = 1200;
const out = (u: number) => 1 - (1 - u) ** 3;
/** Up, a little too far, and settled. */
const springs = (u: number) => 1 + 2.4 * (u - 1) ** 3 + 1.4 * (u - 1) ** 2;
const still = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A letter's file comes when it is first drawn, and a canvas does not wait for it. */
const letters = (lines: readonly OwnPhrase[]) => Promise.race([
  Promise.all([400, 600].map(weight => document.fonts?.load(`${weight} 20px ${FACE}`, lines.map(({ text, source }) => text + (source ?? '')).join('')))).catch(() => undefined),
  new Promise(done => { window.setTimeout(done, LETTERS_BY_MS); })]);

type Ground = { kind: 'photo'; sheet: HTMLCanvasElement; ground: PhotoGround } | { kind: 'home'; image: HTMLImageElement; H: number; scene: Scene };
interface Made { ground: Ground; /** On a photo, the one line and where it is held. */ held: { phrase: OwnPhrase; card: Card; x: number; y: number } | null; /** On home, the lines. */ placed: Placed[] }

/** Home's own picture as a place for words: the bubble and WAKA stay clear, and the small name at the foot. */
function sceneOf({ area, bubble, being }: HomePicture): { H: number; scene: Scene } {
  const k = WIDE / area.w, H = area.h * k, b = bubble!, w = being!;
  const cx = (w.x + w.w / 2) * k, cy = (w.y + w.h / 2) * k, r = w.w * k / 2;
  return { H, scene: { W: WIDE, H, being: { x: cx, y: cy }, field: { x: 24, y: 44, x2: WIDE - 24, y2: H - 48 },
    clear: [{ x: b.x * k - 6, y: b.y * k - 14, x2: (b.x + b.w) * k + 6, y2: (b.y + b.h) * k + 14 }, { x: cx - r * 1.12, y: cy - r * 0.9, x2: cx + r * 1.12, y2: cy + r * 0.86 }] } };
}

export default function PhrasePicture({ photos, reader, home, locale, onMade }: {
  /** Newest first, with the inspiration each came with. */
  photos: readonly { id: string; from: string }[];
  reader: PhraseReader;
  /** Home's own picture, for whoever has no photo. */
  home: () => Promise<HomePicture>;
  locale: SupportedLocale;
  /** The file on screen, or null while it changes. */
  onMade: (blob: Blob | null) => void;
}) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const canvas = useRef<HTMLCanvasElement>(null), live = useRef(true), done = useRef(onMade);
  done.current = onMade;
  const [made, setMade] = useState<Made | null>(null), [busy, setBusy] = useState(true), [picked, setPicked] = useState<string | null>(null), [failed, setFailed] = useState(false);
  const now = useRef<Made | null>(null);
  /** Which photo stands; past the last one, home. A photo that never came is passed over. */
  const at = useRef(0), lost = useRef(new Set<number>());
  const [places, setPlaces] = useState(photos.length + 1);
  const measure = useMemo(() => measureWith(FACE), []);

  /* ── painting ── */
  const paint = useCallback((night = 1, up = 1) => {
    const pen = canvas.current?.getContext('2d'), it = now.current;
    if (!pen || !it) return;
    if (it.ground.kind === 'photo') { if (it.held) paintPhoto(pen, { ...it.ground, ...it.held, face: FACE, night, up }, SCALE); }
    else paintHome(pen, it.ground.image, it.placed, it.ground.scene.being, FACE, it.ground.H, SCALE, up);
  }, []);
  const quiet = useRef(0), moving = useRef(0);
  /** The file, once nothing has moved for a moment. */
  const file = useCallback(() => {
    window.clearTimeout(quiet.current);
    done.current(null);
    const turn = quiet.current = window.setTimeout(() => { canvas.current?.toBlob(blob => { if (live.current && turn === quiet.current) done.current(blob); }, 'image/png'); }, QUIET_MS);
  }, []);
  const show = useCallback((next: Made) => { now.current = next; setMade(next); }, []);
  /** Plays once and ends whole; with less motion it only ends. */
  const play = useCallback((ms: number, step: (u: number) => void) => new Promise<void>(end => {
    cancelAnimationFrame(moving.current);
    if (still()) { step(1); end(); return; }
    let from = 0;
    const tick = (time: number) => { from ||= time; const u = Math.min(1, (time - from) / ms); if (!live.current) { end(); return; } step(u); if (u < 1) moving.current = requestAnimationFrame(tick); else end(); };
    moving.current = requestAnimationFrame(tick);
  }), []);
  useEffect(() => { live.current = true; return () => { live.current = false; cancelAnimationFrame(moving.current); window.clearTimeout(quiet.current); done.current(null); }; }, []);

  /* ── what stands ── */
  const hold = useCallback((phrase: OwnPhrase, ground: PhotoGround, where?: { x: number; y: number }) => { const card = cardOf(phrase, measure), first = heldFirst(card, ground); return { phrase, card, ...(where ? heldWithin(card, where.x, where.y) : first) }; }, [measure]);
  const open = useCallback(async (line: OwnPhrase | null) => {
    setBusy(true); setPicked(null); setFailed(false); done.current(null);
    try {
      for (;;) {
        const index = at.current, photo = photos[index];
        try {
          const [ground, lines] = await Promise.all([photo
            ? reader.fit(photo.from).then(fit => { if (!fit) throw new Error('Not one to hold up'); return openPhoto(photo.id); }).then((image): Ground => { const sheet = photoSheet(image, SCALE); return { kind: 'photo', sheet, ground: groundOf(sheet) }; })
            : home().then(async (taken): Promise<Ground> => ({ kind: 'home', image: await drawable(taken.blob), ...sceneOf(taken) })), reader.ready(photo ? 2 : MOST + 1)]);
          await letters(lines);
          if (!live.current) return;
          const lead = line ?? lines[0];
          if (!lead) throw new Error('None of their words came');
          const sheet = canvas.current!;
          sheet.width = LEAST_WIDE; sheet.height = Math.round((ground.kind === 'photo' ? TALL : ground.H) * SCALE);
          if (ground.kind === 'photo') {
            moved.current = false;
            show({ ground, held: hold(lead, ground.ground), placed: [] });
            paint(0, 0);
            await play(NIGHT_MS, u => paint(out(u), u * NIGHT_MS < 80 ? 0 : springs(Math.min(1, (u * NIGHT_MS - 80) / COMES_MS))));
          } else {
            const from = Math.max(0, lines.findIndex(({ id }) => id === lead.id));
            const placed = arrange([...lines.slice(from), ...lines.slice(0, from)].slice(0, MOST), ground.scene, measure);
            show({ ground, held: null, placed });
            await play(NIGHT_MS, u => paint(1, out(u)));
          }
          paint();
          file();
          return;
        } catch (error) {
          if (!photo || !reader.found.length) throw error;
          /* It did not come: the next one stands in its place. */
          lost.current.add(index); setPlaces(count => count - 1);
          at.current = nextPlace(index);
        }
      }
    } catch { if (live.current) setFailed(true); } finally { if (live.current) setBusy(false); }
    function nextPlace(index: number) { let to = index; do to = (to + 1) % (photos.length + 1); while (lost.current.has(to)); return to; }
  }, [photos, reader, home, measure, hold, show, paint, play, file]);
  useEffect(() => { void open(null); }, [open]);

  const otherPhoto = () => {
    if (busy) return;
    do at.current = (at.current + 1) % (photos.length + 1); while (lost.current.has(at.current));
    void open(now.current?.held?.phrase ?? now.current?.placed[0] ?? null);
  };
  const otherWords = async () => {
    const it = now.current;
    if (busy || !it) return;
    setBusy(true); done.current(null);
    const standing = it.held ? [it.held.phrase.id] : it.placed.map(({ id }) => id), old = it.held?.phrase ?? it.placed.find(({ id }) => id === picked) ?? it.placed[0];
    const from = reader.found.findIndex(({ id }) => id === old?.id);
    const lines = await reader.ready(Math.max(from, ...standing.map(id => reader.found.findIndex(line => line.id === id))) + 3);
    await letters(lines);
    if (!live.current) return;
    const next = [...lines.slice(from + 1), ...lines.slice(0, from + 1)].find(({ id }) => !standing.includes(id));
    if (next && it.held && it.ground.kind === 'photo') {
      /* It goes down with the old one and comes up with the new. */
      await play(GOES_MS, u => paint(1, 1 - u * u));
      if (!live.current) return;
      show({ ...it, held: hold(next, it.ground.ground, moved.current ? it.held : undefined) });
      await play(COMES_MS, u => paint(1, springs(u)));
    } else if (next && it.ground.kind === 'home' && old) {
      const { scene } = it.ground, was = old as Placed, others = it.placed.filter(({ id }) => id !== was.id), first = it.placed[0]?.id === was.id;
      const stood = place(next, first, [was.x + was.w / 2 - scene.being.x, was.y + was.h / 2 - scene.being.y, was.side], scene, others, measure);
      if (stood) { show({ ...it, placed: it.placed.map(one => (one.id === was.id ? stood : one)) }); if (picked) setPicked(next.id); }
    }
    paint(); file(); setBusy(false);
  };
  const takeOff = () => {
    const it = now.current;
    if (busy || !it || !picked || it.placed.length < 2) return;
    show({ ...it, placed: it.placed.filter(({ id }) => id !== picked) });
    setPicked(null); paint(); file();
  };

  /* ── by hand ── */
  const moved = useRef(false), [touched, setTouched] = useState(false);
  const drag = useRef<{ id: string; dx: number; dy: number; k: number; from: [number, number]; far: boolean } | null>(null);
  const move = (id: string, x: number, y: number) => {
    const it = now.current;
    if (!it) return;
    if (it.held) { show({ ...it, held: { ...it.held, ...heldWithin(it.held.card, x, y) } }); moved.current = true; }
    else if (it.ground.kind === 'home') {
      const one = it.placed.find(row => row.id === id), to = one && nearest({ ...one, x, y }, it.ground.scene, it.placed.filter(row => row.id !== id));
      if (to) show({ ...it, placed: it.placed.map(row => (row.id === id ? { ...row, ...to } : row)) });
    }
    setTouched(true); paint(); file();
  };
  const placeOf = (id: string) => { const it = now.current; return it?.held ?? it?.placed.find(row => row.id === id) ?? null; };
  const down = (id: string) => (event: PointerEvent<HTMLButtonElement>) => {
    const stood = placeOf(id), edge = canvas.current?.getBoundingClientRect();
    if (busy || !stood || !edge?.width || event.button > 0) return;
    const k = WIDE / edge.width;
    drag.current = { id, k, dx: stood.x - event.clientX * k, dy: stood.y - event.clientY * k, from: [event.clientX, event.clientY], far: false };
    event.currentTarget.setPointerCapture?.(event.pointerId);
  };
  const drags = (event: PointerEvent) => {
    const by = drag.current;
    if (!by) return;
    /* A finger is never quite still: a press is not a move. */
    if (!by.far && Math.hypot(event.clientX - by.from[0], event.clientY - by.from[1]) < 5) return;
    by.far = true;
    move(by.id, by.dx + event.clientX * by.k, by.dy + event.clientY * by.k);
  };
  const up = () => { drag.current = null; };
  const keys = (id: string) => (event: KeyboardEvent) => {
    const by = ({ ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] } as Record<string, [number, number]>)[event.key], stood = by && placeOf(id);
    if (!by || !stood || busy) return;
    event.preventDefault();
    move(id, stood.x + by[0], stood.y + by[1]);
  };

  const H = made?.ground.kind === 'home' ? made.ground.H : TALL;
  const handles = made?.held ? [{ id: made.held.phrase.id, text: made.held.phrase.text, box: heldBox(made.held.card, made.held.x, made.held.y) }] : (made?.placed ?? []).map(one => ({ id: one.id, text: one.text, box: { x: one.x - 8, y: one.y - 5, w: one.w + 16, h: one.h + 10 } }));
  const onHome = made?.ground.kind === 'home';
  return <div className="waka-phrases" aria-busy={busy}>
    <div className="waka-phrases-stage">
      <div className="waka-phrases-sheet" style={{ '--phrases-ratio': WIDE / H } as React.CSSProperties}>
        <canvas ref={canvas} role="img" aria-label={say('pictureWordsTitle')} />
        {handles.map(({ id, text, box }) => <button key={onHome ? id : 'held'} type="button" className="waka-phrases-one" aria-label={text} aria-describedby="waka-phrases-hint" aria-pressed={onHome ? picked === id : undefined}
          style={{ left: `${box.x / WIDE * 100}%`, top: `${box.y / H * 100}%`, width: `${box.w / WIDE * 100}%`, height: `${box.h / H * 100}%` }}
          onPointerDown={down(id)} onPointerMove={drags} onPointerUp={up} onPointerCancel={up} onKeyDown={keys(id)}
          onClick={() => { if (onHome) setPicked(was => (was === id ? null : id)); }} />)}
      </div>
    </div>
    {failed ? <p className="waka-phrases-hint" role="alert">{say('worldShareRenderFailed')}</p>
      : <p id="waka-phrases-hint" className="waka-phrases-hint" data-done={touched || undefined}>{say('pictureWordsDrag')}</p>}
    <div className="waka-phrases-acts">
      {failed ? <button type="button" onClick={() => { now.current = null; setMade(null); void open(null); }}>{say('worldRetry')}</button> : null}
      {!failed && reader.found.length > handles.length && handles.length ? <button type="button" aria-disabled={busy || undefined} onClick={() => void otherWords()}>{say('pictureWordsOther')}</button> : null}
      {!failed && places > 1 ? <button type="button" aria-disabled={busy || undefined} onClick={otherPhoto}>{say('pictureWordsPhoto')}</button> : null}
      {onHome && picked && made.placed.length > 1 ? <button type="button" aria-disabled={busy || undefined} onClick={takeOff}>{say('pictureWordsOff')}</button> : null}
    </div>
  </div>;
}
