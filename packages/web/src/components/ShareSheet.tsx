/**
 * SHARE A SAVE AS AN IMAGE. (What is on your mind is home itself, taken as a
 * picture: `HomePicture`, 2026-12-29. It was a card here.)
 *
 * Founder, 2026-10-15: "an extremely streamlined, intuitive experience the
 * user would want to share something ... share an inspiration, share their
 * current top of mind or share their principle ... a preview, save it to
 * share as an image, like how Strava and other products really make that
 * sharing experience nice."
 *
 * ── WHAT "STREAMLINED" MEANT, MEASURED AGAINST THE PRINCIPLE SHARE ───────
 *
 * The principle share already renders a real image and survives every
 * failure it can meet, and none of that is redone here: the same renderer
 * draws this card, so the three kinds are one family. What this sheet does
 * differently is the order of things. It opens on the finished card, and
 * one press sends it.
 *
 * ── ONE DESIGN, AND THE WORDS ARE EDITED WHERE THEY ARE ─────────────────
 *
 * Founder, 2026-10-16: "let's not add options to change background or like
 * design. Let's just have one design. The first main design is what I like
 * the most" — so the looks row, and the name switch with it, are gone: the
 * card is the dark square one, signed with your name. "The user should be
 * able to edit wording in the speech bubble directly rather than having the
 * edit wording thing" — so there is no second box under the card: pressing
 * the words opens them for editing in the bubble itself, set in the card's
 * own face, size and colours, and the picture redraws when you are done.
 * Its way out is the shared header's "<" (Close), top-left, as on every
 * sheet (nav system); Escape and the backdrop call the same handler.
 *
 * ── WHAT IT NEVER DOES ──────────────────────────────────────────────────
 *
 * It never writes to the server. Editing the words here changes the card
 * and nothing else — the save is exactly as it was.
 * It never produces a link: nothing of a person's is public unless they
 * made it so, and an image is the one thing that leaves without opening a
 * door behind it. And it never claims a share happened: a native sheet
 * closing says only that it closed.
 */
import { useEffect, useMemo, useRef, useState } from "react";

import { CardWords } from "./CardWords";
import { DialogSurface } from "./DialogSurface";
import { SurfaceHeader } from "./SurfaceHeader";
import { cardPhoto } from "../lib/card-photo";
import { ArtifactLayoutError, renderShareCard, type PrincipleArtifactContent, type ShareCardLayout } from "../lib/principle-artifact";
import { t, type SupportedLocale } from "../lib/locales";
import { SHARE_NOTICE_KEY, useShareImage } from "../lib/use-share-image";
import { FACE } from "../lib/face";
import type { ShareTarget } from "../lib/share-target";

/** The one design: the first one, dark and square. */
const CARD_LOOK = { appearance: "dark", format: "square" } as const;

/** WHERE THE WORDS ARE EDITED BEFORE ANY CARD HAS BEEN DRAWN — when the
    kept words themselves cannot be drawn (too long for the card, or empty),
    so the sheet opens on a failure with no bubble reported. A plain bubble
    in the top-of-mind's proportions, so the words can still be fixed where
    they would be. */
const BLANK_LAYOUT: ShareCardLayout = {
  width: 1080, height: 1080,
  bubble: { x: 112, y: 240, w: 856, h: 520, radius: 49, fill: "#d7cdbb" },
  text: { x: 153, y: 271, w: 774, size: 36, leading: 18.85 / 13, weight: 400, family: FACE, ink: "#11131a", align: "center" },
  edit: { x: 112, y: 240, w: 856, h: 520, padTop: 31, padX: 41, padBottom: 26, radiusTop: 49, radiusBottom: 49, rotation: 0, origin: { x: 540, y: 500 } },
};

type PhotoState = { step: "none" } | { step: "loading" } | { step: "ready" } | { step: "failed" };

export function ShareSheet({ target, locale, onClose }: {
  target: ShareTarget;
  locale: SupportedLocale;
  onClose: () => void;
}) {
  const say = (key: Parameters<typeof t>[1]) => t(locale, key);
  const [words, setWords] = useState(target.text);
  const [layout, setLayout] = useState<ShareCardLayout | null>(null);
  /* Whether the last draw failed. Sticky until a draw succeeds — not cleared
     when the next attempt starts — so the field keeps its place and its
     solid look while the person types the fix. */
  const [failed, setFailed] = useState(false);
  const [photo, setPhoto] = useState<PhotoState>(target.photoId ? { step: "loading" } : { step: "none" });
  const photoRef = useRef<ImageBitmap | null>(null);
  const [photoAttempt, setPhotoAttempt] = useState(0);
  const [preview, setPreview] = useState<{ key: string; url: string; blob: Blob } | null>(null);
  /* The live preview's object URL, held outside state so the one left
     standing when the sheet closes is released. */
  const previewUrl = useRef<string | null>(null);
  const [renderError, setRenderError] = useState<"empty" | "too_long" | "unavailable" | null>(null);
  const [renderAttempt, setRenderAttempt] = useState(0);

  /* THE PHOTO IS TRIED ONCE AND THE CARD NEVER WAITS ON IT TWICE. The
     attachment is served from storage on another origin, and a browser will
     only let a canvas draw it if that origin allows the read. When it does
     not, the card is the words alone and one line says so — a card that
     never appears because a picture could not be fetched would be the worse
     failure by far. */
  useEffect(() => {
    if (!target.photoId) return undefined;
    const controller = new AbortController();
    /* AND IT IS TRIED FOR A BOUNDED TIME. "Tried once" said nothing about how
       long once lasts: a storage request that never answered held the card
       in "waiting for the photo" for as long as the sheet was open. Past
       fifteen seconds it is the words alone, the same as a refused read.
       `closed` tells the sheet closing apart from the clock running out —
       both abort, and only one of them should say anything. */
    let closed = false;
    const timeout = window.setTimeout(() => controller.abort(), 15_000);
    void (async () => {
      try {
        photoRef.current = await cardPhoto(target.photoId!, controller.signal);
        setPhoto({ step: "ready" });
      } catch {
        if (!closed) setPhoto({ step: "failed" });
      } finally {
        window.clearTimeout(timeout);
      }
    })();
    return () => { closed = true; window.clearTimeout(timeout); controller.abort(); };
  }, [target.photoId, photoAttempt]);

  const content = useMemo<PrincipleArtifactContent>(() => ({
    items: [{ text: words }],
    /* No name on the card — founder, 2026-10-16: "don't write the name on
       the bottom left". The WAKA mark is the card's only signature. */
    name: "",
    appearance: CARD_LOOK.appearance,
    format: CARD_LOOK.format,
    kind: target.kind,
    ...(target.proof ? { proof: target.proof } : {}),
    /* `say` follows `locale`, which is the dependency. */
  }), [words, target.kind, target.proof, locale]);
  const contentKey = `${JSON.stringify(content)}|${photo.step}`;

  useEffect(() => {
    if (photo.step === "loading") return undefined;
    let alive = true;
    setRenderError(null);
    setNotice(null);
    /* A beat after the last keystroke, so typing does not draw a card per
       letter. The same pause the principle share uses. */
    const timer = window.setTimeout(() => {
      void renderShareCard({ ...content, photo: photoRef.current })
        .then((result) => {
          if (!alive) return;
          if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
          const url = URL.createObjectURL(result.blob);
          previewUrl.current = url;
          setPreview({ key: contentKey, url, blob: result.blob });
          setLayout(result.layout);
          setFailed(false);
        })
        .catch((error) => {
          if (!alive) return;
          setRenderError(error instanceof ArtifactLayoutError ? error.code : "unavailable");
          setFailed(true);
          /* Never drawn: the field sits on a blank bubble from now until a
             draw succeeds, through every keystroke in between. */
          setLayout((prior) => prior ?? BLANK_LAYOUT);
        });
    }, 150);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
    /* `content` is folded into `contentKey`; the key is what changes. */
  }, [contentKey, renderAttempt]);

  useEffect(() => () => {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    photoRef.current?.close?.();
  }, []);

  /* THE FIELD NEVER GOES AWAY ON A FAILURE. Words too long for the card, or
     none, are fixed where they are: the last good card stays with the field
     over it, shown solid so the stale drawing under it cannot be read as the
     words, and the reason sits beneath. Before any card has drawn, the field
     sits on a blank bubble (`BLANK_LAYOUT`). */
  const photoOnly = Boolean(target.photoId) && !words.trim();
  const photoMissing = photoOnly && photo.step === "failed";
  const shownLayout = layout;
  const live = failed || !preview;
  const ready = Boolean(preview && preview.key === contentKey && !renderError && !photoMissing);
    const filenames = useMemo(() => ({ download: "waka-inspiration.png", share: "waka-inspiration.png" }), []);
  /* SHARE IS ALWAYS THERE. Founder, 2026-10-16: "a save button icon and a
     share button icon". Where the device has a share sheet, it opens it; a
     desktop browser has none, so there sharing means the image on the
     clipboard, ready to paste into whatever you post with — and failing
     that, the saved file (`fallback: "copy"` in useShareImage). */
  const { busy, notice, setNotice, canDownload, download, share } = useShareImage(ready ? preview?.blob ?? null : null, filenames, { fallback: "copy" });

  const title = say("worldShareInspirationSheet");
  const alt = [target.proof, words || (photo.step === "ready" ? say("worldPhotoSpoken") : "")].filter(Boolean).join("\n");

  return (
    <>
      <button className="jar-review-backdrop" type="button" tabIndex={-1} aria-hidden="true" onClick={onClose} />
      <DialogSurface className="jar-seek jar-thing-share" aria-label={title} onClose={onClose} data-jar-chrome="1">
        <SurfaceHeader locale={locale} back={{ kind: "close", onBack: onClose }} title={title} />
        <div className="jar-share-body">
          <div className="jar-share-stage" aria-busy={!ready && !renderError}>
            {!photoMissing && !(photoOnly && photo.step === "loading") && (preview || shownLayout) ? (
              <div className={preview ? "jar-share-card" : "jar-share-card jar-share-card--blank"}>
                {preview ? <img src={preview.url} alt={alt} /> : null}
                {shownLayout && !(photoOnly && photo.step === "ready" && (ready || !target.text.trim())) ? <CardWords layout={shownLayout} words={words} label={say("worldShareWords")} live={live} busy={busy} onChange={setWords} /> : null}
              </div>
            ) : null}
            {photoMissing ? (
              <p role="alert">{say("worldSharePhotoLoadFailed")} <button type="button" onClick={() => { setRenderError(null); setPhoto({ step: "loading" }); setPhotoAttempt(n => n + 1); }}>{say("worldRetry")}</button></p>
            ) : renderError ? (
              <p role="alert">
                {say(renderError === "too_long" ? "worldShareTooLongCard" : renderError === "empty" ? "worldShareEmpty" : "worldShareRenderFailed")}
                {renderError === "unavailable" ? (
                  <button type="button" onClick={() => setRenderAttempt((n) => n + 1)}>{say("worldRetry")}</button>
                ) : null}
              </p>
            ) : !preview ? (
              <p role="status" className="jar-share-quiet">{say("worldShareRendering")}</p>
            ) : null}
          </div>

          {words !== target.text ? (
            <p className="jar-share-hint-line">
              <button type="button" className="jar-share-link" onClick={() => setWords(target.text)}>{say("worldShareOriginal")}</button>
            </p>
          ) : null}

          {photo.step === "failed" && !photoMissing ? <p className="jar-share-quiet" role="status">{say("worldSharePhotoLeftOut")}</p> : null}
        </div>
        {/* THE ACT IS THE WORD "SHARE" (audit SHARE-02, 2026-12-27). A save,
            the week and a principle each had their own design for the one
            act: two bare icons here, a word on the week, a white square
            button on a principle. All three say "Share" as a word in full
            ink under the picture, and the save and the principle put
            "Save image" beside it as the quiet second word. This
            replaces "a save button icon and a share button icon ... just
            put the icon" (founder, 2026-10-16): still no filled button, but
            a bare icon names nothing (Law 1) and is not one of the looks an
            act may wear. */}
        <footer>
          <span className="jar-share-actions">
            <button type="button" className="jar-share-word" aria-label={say("worldShareSheet")} disabled={!ready || busy} onClick={() => void share()}>{say("worldShare")}</button>
            {canDownload ? <button type="button" className="jar-share-word jar-share-word--quiet" disabled={!ready || busy} onClick={download}>{say("worldShareDownload")}</button> : null}
          </span>
          {notice ? (
            <p role="status" className="jar-share-quiet">
              {say(SHARE_NOTICE_KEY[notice])}
            </p>
          ) : null}
        </footer>
      </DialogSurface>
    </>
  );
}
