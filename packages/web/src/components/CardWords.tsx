/**
 * THE WORDS OF A PICTURE, CHANGED WHERE THEY ARE (`ShareSheet`, `ThenNowShare`). A field over one bubble of the
 * drawn card: clear at rest, so a press on the words is a press in it, and the bubble's own colour while they type.
 */
import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import type { ShareCardLayout } from "../lib/principle-artifact";
import { textLang } from "../lib/text-lang";

/** Card pixels → a length that scales with the card as it is shown. The
    stage is a size container, so `cqw` is a hundredth of the card's width. */
const cq = (px: number, cardWidth: number) => `${(px / cardWidth) * 100}cqw`;

/** HOW MUCH LARGER THE EDITOR IS LAID OUT ON A TOUCH SCREEN, so its words can
    be set at the 16px focus-zoom floor and still be drawn at the card's size.

    Mobile Safari zooms the whole page when a field under 16px takes focus
    (the floor in chrome.css, `test/no-focus-zoom.test.ts`), and on a phone
    the card's words are shown at ~11px — so on a coarse pointer the floor
    wins and the field's text is 16px. Left at that, the words in the bubble
    grew half again and broke onto other lines the moment you pressed them.
    Instead the field is laid out `floorPx / shownPx` times larger — box,
    padding, corners and text alike, so every line breaks where the drawn
    one does — and scaled back down by the same factor. Its computed size
    stays at the floor (no zoom); what you see is the home ratio. Below 1
    where the card is shown LARGER than the floor (a tablet): the floor
    pins the field's size there too, so it is laid out smaller and scaled
    up to the drawn size. 1 when nothing is measured. */
export function touchEditorScale(shownPx: number, floorPx: number): number {
  if (!(shownPx > 0) || !(floorPx > 0)) return 1;
  return floorPx / shownPx;
}

/** Slack on the editor's line width, in CSS px as seen: the canvas wraps at
    the widest line exactly, and a field a sub-pixel narrower than the
    measured text would break that line early. */
const WRAP_SLACK_PX = 2;

export function CardWords({ layout, words, label, live, grows = true, busy, onChange }: {
  layout: ShareCardLayout;
  words: string; label: string;
  /** Nothing drawn says these words yet, so the field shows them itself. */
  live: boolean;
  /** False where something is said under it: it keeps its size, and what is more scrolls. */
  grows?: boolean;
  busy: boolean;
  onChange: (words: string) => void;
}): JSX.Element {
  const inlineRef = useRef<HTMLTextAreaElement | null>(null);
  const [touchScale, setTouchScale] = useState(1);
  const [editing, setEditing] = useState(false);
  /* THE TOUCH SCALE (`touchEditorScale`), measured against the card as it is
     shown and the size the stylesheet's floor actually gives the field —
     read from the field, so the floor stays the stylesheet's to set. Only on
     a coarse pointer: a mouse never meets the zoom, and there the field is
     the card's own size. */
  useLayoutEffect(() => {
    const measure = () => {
      /* The card it stands in. */
      const box = inlineRef.current?.parentElement;
      const field = inlineRef.current;
      const coarse = typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches;
      if (!coarse || !box || !field) { setTouchScale(1); return; }
      const shown = (layout.text.size * box.getBoundingClientRect().width) / layout.width;
      const floor = parseFloat(window.getComputedStyle(field).fontSize);
      setTouchScale(touchEditorScale(shown, floor));
    };
    measure();
    if (typeof ResizeObserver !== "function" || !inlineRef.current?.parentElement) return undefined;
    const observer = new ResizeObserver(measure);
    observer.observe(inlineRef.current.parentElement);
    return () => observer.disconnect();
  }, [layout]);

  /* THE FIELD GROWS RATHER THAN HIDE A LINE. A browser's wrap is not the
     canvas's to the pixel (a font fallback, a hinting difference), and a
     field exactly the bubble's height then pushed its last line — and the
     caret on it — out of sight. While you type (or after a failed draw) the
     field grows to all its words, down to the card's foot; its own fill
     grows with it, so the bubble is behind every line. Past the foot it
     scrolls. At rest it is the bubble's size again. `--share-grow` is set
     here, not in `style`, so a render never resets it mid-keystroke. */
  useLayoutEffect(() => {
    const field = inlineRef.current;
    const box = field?.parentElement;
    if (!field) return;
    field.style.setProperty("--share-grow", "0px");
    if (!grows || !editing && !live) return;
    const over = field.scrollHeight - field.clientHeight;
    if (!(over > 0)) return;
    /* The room under the field, as laid out (before the touch scale-back). */
    const cardHeight = box ? box.getBoundingClientRect().height : 0;
    const below = cardHeight > 0
      ? cardHeight * (1 - (layout.edit.y + layout.edit.h) / layout.height) * touchScale
      : Number.POSITIVE_INFINITY;
    field.style.setProperty("--share-grow", `${Math.max(0, Math.min(over, below))}px`);
  }, [words, editing, live, grows, layout, touchScale]);

  /* THE WORDS, EDITABLE IN THE BUBBLE. A textarea laid exactly over the
     bubble the renderer reports, in the card's own face, size and inks. At
     rest it is clear, so the picture shows through and pressing the words is
     pressing the field; while it has focus it takes the bubble's colour, so
     you type into the bubble itself, and the card redraws a beat after each
     change. Escape leaves the words without closing the sheet. */
  /* The renderer says which part of the bubble the words fill (under a photo, when there is one) and
     the padding that lands each line where the drawn one is. */
  /* On a touch screen every length is `touchScale` times larger and the
     whole field is scaled back down from its top-left corner, so the text
     can sit at the 16px floor and still land on the drawn lines. */
  /* The kept note is drawn a little crooked, so its field turns the same
     way about the same point (`layout.edit.rotation`, `.origin`). Transforms
     run right to left: back to the card's size first, then the turn. */
  const f = touchScale;
  const inline: CSSProperties = (() => {
    const L = layout;
    const at = (px: number) => cq(px, L.width);
    const slack = WRAP_SLACK_PX * f;
    const centred = L.text.align === "center";
    const turn = L.edit.rotation
      ? `translate(${at(L.edit.origin.x - L.edit.x)}, ${at(L.edit.origin.y - L.edit.y)}) rotate(${L.edit.rotation}rad) translate(${at(L.edit.x - L.edit.origin.x)}, ${at(L.edit.y - L.edit.origin.y)})`
      : "";
    const transform = [turn, f !== 1 ? `scale(${1 / f})` : ""].filter(Boolean).join(" ");
    return {
      left: centred ? `calc(${(L.edit.x / L.width) * 100}% - ${WRAP_SLACK_PX / 2}px)` : `${(L.edit.x / L.width) * 100}%`,
      top: `${(L.edit.y / L.height) * 100}%`,
      width: `calc(${(L.edit.w / L.width) * 100 * f}% + ${slack}px)`,
      height: `calc(${(L.edit.h / L.height) * 100 * f}% + var(--share-grow, 0px))`,
      padding: `${at(L.edit.padTop * f)} ${at(L.edit.padX * f)} 0`,
      borderRadius: `${at(L.edit.radiusTop * f)} ${at(L.edit.radiusTop * f)} ${at(L.edit.radiusBottom * f)} ${at(L.edit.radiusBottom * f)}`,
      textAlign: L.text.align,
      fontFamily: L.text.family,
      fontWeight: L.text.weight,
      fontSize: at(L.text.size * f),
      lineHeight: L.text.leading,
      ...(transform ? { transform, transformOrigin: "0 0" } : {}),
      ["--share-ink" as string]: L.text.ink,
      ["--share-fill" as string]: L.bubble.fill,
    };
  })();

  return <textarea
    ref={inlineRef}
    className={live ? "jar-share-inline jar-share-inline--live" : "jar-share-inline"}
    data-touch-scale={f !== 1 ? f.toFixed(3) : undefined}
    style={inline}
    aria-label={label} lang={textLang(words)}
    maxLength={2000}
    value={words}
    disabled={busy}
    spellCheck={editing}
    onFocus={() => setEditing(true)}
    onBlur={() => setEditing(false)}
    onKeyDown={(event) => {
      if (event.key === "Escape") { event.stopPropagation(); event.currentTarget.blur(); }
    }}
    onChange={(event) => onChange(event.target.value)}
  />;
}
