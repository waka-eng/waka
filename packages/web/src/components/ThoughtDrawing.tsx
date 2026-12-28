import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { DrawingSource, DrawingSpec } from '../lib/drawing-spec';
import { DRAWING_MAX_WIDTH, layDrawing, type DrawingForm } from '../lib/drawing-layout';
import { drawingInWords } from '../lib/drawing-words';
import { t } from '../lib/locales';
import { textLang } from '../lib/text-lang';
import '../styles/drawing.css';

/** A thing in the drawing that is not of this inspiration, and what a press opens. */
export interface DrawnFrom { thing: string; kind: DrawingSource; id: string; /** False: what it showed is no longer there under those words. */ opens?: boolean }

/**
 * ═══ THINK IN PICTURES (founder, 2026-12-28) ═══
 *
 * "really leverage what Claude does best to visualize saved inspirations,
 * how they connect to other inspirations, how I should think about that
 * specific inspiration ... visualize that inspiration in a way I can like
 * understand it further." And then: "that same visual should also like bring
 * in things they saved before, their current top of mind principle".
 *
 * A model said what the things are and how they relate; every place, line and
 * light here is this app's own (`drawing-layout.ts`). Everything it wrote is
 * rendered as text, never as markup.
 *
 * WHERE A THING COMES FROM IS ITS FORM, never a colour and never a legend: an
 * idea of this inspiration is words in the night; one of their inspirations
 * is the card an inspiration is everywhere; a line of WAKA's is the pale
 * light WAKA speaks in; a principle of theirs stands between two rules, as
 * something set down. Those three can be pressed.
 *
 * It draws itself once, in the order it should be thought, then stands.
 */
export function ThoughtDrawing({ spec, from, sentence, question, first, onSeen, onOpen, onAsk }: {
  spec: DrawingSpec; from: readonly DrawnFrom[]; sentence: string; question: string | null;
  /** True the first time this person sees it. */ first: boolean;
  /** It has come into view for the first time, so it has begun to draw itself. */ onSeen?: () => void;
  onOpen?: (from: DrawnFrom) => void; onAsk?: () => void;
}) {
  const box = useRef<HTMLDivElement>(null), [width, setWidth] = useState(342), [draws] = useState(first);
  useLayoutEffect(() => {
    const at = box.current; if (!at) return;
    const read = () => { const now = Math.min(DRAWING_MAX_WIDTH, Math.floor(at.getBoundingClientRect().width)); if (now > 0) setWidth(now); };
    read();
    if (typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(read); watch.observe(at); return () => watch.disconnect();
  }, []);
  /* Drawn when it is SEEN, not when it is mounted: under a long inspiration it
     waits, its space already held, until enough of it is on the screen and clear of the bar. */
  const [seen, setSeen] = useState(false), tell = useRef(onSeen); tell.current = onSeen;
  useEffect(() => {
    if (!draws || seen) return;
    const begin = () => { setSeen(true); tell.current?.(); };
    if (typeof IntersectionObserver === 'undefined') { begin(); return; }
    const watch = new IntersectionObserver(rows => { if (rows.some(row => row.isIntersecting)) { watch.disconnect(); begin(); } }, { threshold: 0.4, rootMargin: '0px 0px -96px 0px' });
    if (box.current) watch.observe(box.current); return () => watch.disconnect();
  }, [draws, seen]);
  const korean = textLang(sentence) === 'ko', sources = useMemo(() => new Map(from.map(row => [row.thing, row])), [from]);
  const drawing = useMemo(() => layDrawing(spec, new Map<string, DrawingForm>(from.map(row => [row.thing, row.kind])), width, t(korean ? 'ko-KR' : 'en-US', 'drawingNow')), [spec, from, width, korean]);
  if (!drawing) return null;
  const after = (step: number, late = 0) => ({ '--at': ((step + late) / Math.max(1, drawing.steps)).toFixed(3) }) as CSSProperties;
  const px = (value: number) => `${Math.round(value * 10) / 10}px`;
  return (
    <figure className="waka-drawing" data-draws={draws ? (seen ? '' : 'waits') : undefined} lang={textLang(sentence)}>
      <div className="waka-drawing-space" ref={box}>
        <div className="waka-drawing-field" role="group" aria-label={drawingInWords(spec, korean)} style={{ width: px(drawing.width), height: px(drawing.height) }}>
          <svg aria-hidden="true" focusable="false" viewBox={`0 0 ${drawing.width} ${drawing.height}`} width={drawing.width} height={drawing.height}>
            {drawing.shapes.map((shape, at) => shape.kind === 'ring'
              ? <rect key={at} className="waka-drawing-shape" data-lit={shape.lit || undefined} data-dotted={shape.dotted || undefined} x={shape.x} y={shape.y} width={shape.w} height={shape.h} rx={shape.r} style={after(shape.step)} />
              : shape.kind === 'stand' ? <path key={at} className="waka-drawing-shape" d={`M${shape.x + shape.w / 2} ${shape.y}L${shape.x + shape.w} ${shape.y + shape.h}H${shape.x}Z`} style={after(shape.step)} />
              : <ellipse key={at} className="waka-drawing-shape" data-form={shape.form} data-lit={shape.lit || undefined} data-dotted={shape.dotted || undefined} cx={shape.x + shape.w / 2} cy={shape.y + shape.h / 2} rx={shape.w / 2} ry={shape.h / 2} style={after(shape.step)} />)}
            {drawing.lens ? <path className="waka-drawing-lens" d={drawing.lens.d} style={after(drawing.lens.step)} /> : null}
            {drawing.lines.map((line, at) => <g key={at} className="waka-drawing-line" data-lit={line.lit || undefined} data-dotted={line.dotted || undefined} data-quiet={line.quiet || undefined} style={after(line.step, line.of.length ? 0.35 : 0)}>
              <path d={line.d} pathLength={line.dotted ? undefined : 1} />{line.head ? <path className="waka-drawing-head" d={line.head} /> : null}</g>)}
          </svg>
          {drawing.nodes.map(node => {
            const source = sources.get(node.id), press = source && source.opens !== false && onOpen;
            const words = node.lines.map((line, at) => <span key={at}>{line}{at < node.lines.length - 1 ? ' ' : ''}</span>);
            const style = { ...after(node.step), left: px(node.x), top: px(node.textY - (node.form === 'idea' ? 0 : 9)), width: px(node.w), height: px(node.form === 'idea' ? node.lines.length * node.leading : node.h), fontSize: px(node.size), lineHeight: px(node.leading) };
            const shared = { className: 'waka-drawing-thing', 'data-form': node.form, 'data-lit': node.lit || undefined, 'data-state': node.state, 'data-thing': node.id, style };
            return [
              node.dot ? <i key={`${node.id} dot`} className="waka-drawing-dot" aria-hidden="true" data-lit={node.lit || undefined} data-state={node.state} style={{ ...after(node.step), left: px(node.dot[0]), top: px(node.dot[1]) }} /> : null,
              press ? <button key={node.id} type="button" {...shared} onClick={() => press(source)}>{words}</button> : <span key={node.id} {...shared} aria-hidden="true">{words}</span>,
            ];
          })}
          {drawing.words.map((word, at) => <span key={at} className="waka-drawing-end" aria-hidden="true" style={{ left: px(word.x), top: px(word.y), width: px(word.w) }}>{word.text}</span>)}
        </div>
      </div>
      <figcaption className="waka-drawing-says">{sentence}</figcaption>
      {question ? onAsk ? <button type="button" className="waka-drawing-ask" data-invites="chat" onClick={onAsk}>{question}</button> : <p className="waka-drawing-ask">{question}</p> : null}
    </figure>
  );
}
