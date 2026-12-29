/**
 * ═══ THE PICTURE WITH THEIR OWN WORDS IN IT (founder, 2026-12-29) ═════════
 *
 * "when taking capture to share boradly, i want to help user 꾸며 their image
 * to insert actual phases from their inspirations", and "WAKA arranges, I drag".
 *
 * THEY CHOOSE, WAKA NEVER DOES: before a press on a line of theirs there is no
 * picture here at all, only their lines in rows (`PhraseChoose`). The line they
 * press comes up in WAKA's hands inside the photo it was saved with, and the photo
 * turns to night round its light. With no photo it is home, with the line in WAKA's
 * light, and two more if they press them. Another line, a photo of theirs, or drag.
 *
 * Chosen out of eight ways drawn and tried on a white beach, a face, two words,
 * a long line and no photo at all (docs/six-laws.md).
 *
 * What is on screen is the file. Nothing is sent anywhere until they send it.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type MutableRefObject, type PointerEvent } from 'react';
import { FACE } from '../lib/face';
import { LEAST_WIDE, type HomePicture } from '../lib/home-picture';
import { t, type SupportedLocale } from '../lib/locales';
import { cardOf, heldBox, heldFirst, heldWithin, groundOf, measureWith, paintHome, paintPhoto, photoSheet, TALL, WIDE, type Card, type Ground as PhotoGround } from '../lib/phrase-paint';
import { arrange, beside, nearest, place, type Placed, type Scene } from '../lib/phrase-places';
import { drawable, openPhoto, type OwnPhoto, type OwnPhrase, type PhraseReader } from '../lib/phrase-reads';
import { ChooseLine, ChoosePhoto } from './PhraseChoose';

const MOST = 3, STEP = 8, SCALE = LEAST_WIDE / WIDE;
const COMES_MS = 520, NIGHT_MS = 600, QUIET_MS = 160, LETTERS_BY_MS = 1200;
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

export default function PhrasePicture({ reader, home, locale, onMade, onChoosing, leave }: {
  reader: PhraseReader;
  /** Home's own picture, for whoever has no photo. */
  home: () => Promise<HomePicture>;
  locale: SupportedLocale;
  /** The file on screen, or null while it changes. */
  onMade: (blob: Blob | null) => void;
  /** They are at the rows, and no picture is on screen. */
  onChoosing: (choosing: boolean) => void;
  /** The way back, asked first: true when it only led from the rows to the picture that stood. */
  leave: MutableRefObject<(() => boolean) | null>;
}) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const canvas = useRef<HTMLCanvasElement>(null), live = useRef(true), done = useRef(onMade);
  done.current = onMade;
  const [made, setMade] = useState<Made | null>(null), [busy, setBusy] = useState(true), [picked, setPicked] = useState<string | null>(null), [failed, setFailed] = useState(false);
  const now = useRef<Made | null>(null);
  const [step, setStep] = useState<'line' | 'photo' | null>('line');
  /** The lines they pressed, and the photo behind them; `byHand` once they said which, or none. */
  const chosen = useRef<OwnPhrase[]>([]), photo = useRef<OwnPhoto | null>(null), byHand = useRef(false);
  /** The line the next press takes the place of; null for one more. */
  const swaps = useRef<string | null>(null);
  const [others, setOthers] = useState({ lines: false, photos: false });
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
  /** What they chose, on what they chose. `lead`: the one WAKA holds on a photo. */
  const open = useCallback(async (lead: OwnPhrase) => {
    setBusy(true); setPicked(null); setFailed(false); done.current(null);
    try {
      let ground: Ground | null = null;
      if (photo.current) {
        const opened = await openPhoto(photo.current.id).catch(error => { if (byHand.current) throw error; return null; });
        if (opened) { const sheet = photoSheet(opened, SCALE); ground = { kind: 'photo', sheet, ground: groundOf(sheet) }; } else photo.current = null;
      }
      if (!ground) { const taken = await home(); ground = { kind: 'home', image: await drawable(taken.blob), ...sceneOf(taken) }; }
      await letters(chosen.current);
      if (!live.current) return;
      const sheet = canvas.current!;
      sheet.width = LEAST_WIDE; sheet.height = Math.round((ground.kind === 'photo' ? TALL : ground.H) * SCALE);
      if (ground.kind === 'photo') {
        moved.current = false;
        show({ ground, held: hold(lead, ground.ground), placed: [] });
        paint(0, 0);
        await play(NIGHT_MS, u => paint(out(u), u * NIGHT_MS < 80 ? 0 : springs(Math.min(1, (u * NIGHT_MS - 80) / COMES_MS))));
      } else {
        show({ ground, held: null, placed: arrange(chosen.current, ground.scene, measure) });
        await play(NIGHT_MS, u => paint(1, out(u)));
      }
      paint();
      file();
    } catch { if (live.current) setFailed(true); } finally { if (live.current) setBusy(false); }
  }, [home, measure, hold, show, paint, play, file]);
  const lead = () => chosen.current.find(({ id }) => id === (now.current?.held?.phrase.id ?? picked)) ?? chosen.current.at(-1);

  /* ── the rows ── */
  const node = useRef<HTMLDivElement>(null);
  useEffect(() => { onChoosing(step !== null); if (step === null) node.current?.focus({ preventScroll: true }); }, [step, onChoosing]);
  useEffect(() => {
    leave.current = () => { if (step === null || !now.current) return false; setStep(null); return true; };
    return () => { leave.current = null; };
  }, [step, leave]);
  useEffect(() => { void Promise.all([reader.ready(2), reader.photos(1)]).then(([lines, photos]) => { if (live.current) setOthers({ lines: lines.length > 1, photos: photos.length > 0 }); }); }, [reader]);
  const choose = (which: 'line' | 'photo', swap: string | null = null) => { if (busy) return; swaps.current = swap; setStep(which); };
  const pressLine = async (line: OwnPhrase) => {
    const was = swaps.current, it = now.current;
    chosen.current = was ? chosen.current.map(one => (one.id === was ? line : one)) : [...chosen.current, line].slice(-MOST);
    setStep(null);
    /* The photo it was saved with, until they say which. One more line stands on home. */
    const before = photo.current;
    if (!byHand.current && chosen.current.length === 1) photo.current = reader.photoOf(line.id);
    if (!it || photo.current?.id !== before?.id || (it.ground.kind === 'photo') !== Boolean(photo.current)) { await open(line); return; }
    setBusy(true); done.current(null);
    await letters([line]);
    if (!live.current) return;
    if (it.held && it.ground.kind === 'photo') {
      show({ ...it, held: hold(line, it.ground.ground, moved.current ? it.held : undefined) });
      await play(COMES_MS, u => paint(1, springs(u)));
    } else if (it.ground.kind === 'home') {
      /* What stands stays where it is; only where there is no place for the new one do they all move up for it. */
      const { scene } = it.ground, old = it.placed.find(({ id }) => id === was), rest = it.placed.filter(({ id }) => id !== was);
      const stood = old ? place(line, it.placed[0]?.id === old.id, [old.x + old.w / 2 - scene.being.x, old.y + old.h / 2 - scene.being.y, old.side], scene, rest, measure) : beside(line, scene, rest, measure);
      const placed = !stood ? arrange([line, ...chosen.current.filter(({ id }) => id !== line.id)], scene, measure) : old ? it.placed.map(one => (one.id === old.id ? stood : one)) : [...rest, stood];
      chosen.current = placed.map(({ id }) => chosen.current.find(one => one.id === id)!);
      show({ ...it, placed }); setPicked(placed.length > 1 ? line.id : null);
    }
    if (!live.current) return;
    paint(); file(); setBusy(false);
  };
  const pressPhoto = (next: OwnPhoto | null) => { const line = lead(); byHand.current = true; photo.current = next; setStep(null); if (line) void open(line); };
  const takeOff = () => {
    const it = now.current;
    if (busy || !it || !picked || it.placed.length < 2) return;
    chosen.current = chosen.current.filter(({ id }) => id !== picked);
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
  /** The one a press on “other words” changes: the one in hand, the one pressed, or the only one. */
  const swappable = made?.held?.phrase.id ?? picked ?? (made?.placed.length === 1 ? made.placed[0]!.id : null);
  return <div ref={node} tabIndex={-1} className="waka-phrases" aria-busy={busy} data-choosing={step ? '' : undefined}>
    {step === 'line' ? <ChooseLine reader={reader} without={chosen.current.map(({ id }) => id).filter(id => id !== swaps.current)} locale={locale} onPress={line => void pressLine(line)} /> : null}
    {step === 'photo' ? <ChoosePhoto reader={reader} standing={photo.current !== null} locale={locale} onPress={pressPhoto} /> : null}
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
      {failed ? <button type="button" onClick={() => { const line = lead(); if (line) void open(line); }}>{say('worldRetry')}</button> : null}
      {!failed && swappable && others.lines ? <button type="button" aria-disabled={busy || undefined} onClick={() => choose('line', swappable)}>{say('pictureWordsOther')}</button> : null}
      {!failed && onHome && !picked && others.lines && made.placed.length < MOST ? <button type="button" aria-disabled={busy || undefined} onClick={() => choose('line')}>{say('pictureWordsMore')}</button> : null}
      {(made || failed) && others.photos ? <button type="button" aria-disabled={busy || undefined} onClick={() => choose('photo')}>{say('pictureWordsPhoto')}</button> : null}
      {onHome && picked && made.placed.length > 1 ? <button type="button" aria-disabled={busy || undefined} onClick={takeOff}>{say('pictureWordsOff')}</button> : null}
    </div>
  </div>;
}
