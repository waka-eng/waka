/**
 * ═══ THE FILM, MADE ON THE PHONE ══════════════════════════════════════════
 *
 * The one drawing they watched (`draw.ts`) is asked for each moment again, at
 * a story's own size, and the phone's own encoder makes it an mp4. Nothing is
 * recorded off the screen, so a slow phone makes the same film as a fast one,
 * only later, and nothing leaves the phone.
 *
 * WHERE IT CANNOT BE MADE this gives `null`, and the last picture is what is
 * sent: Safari before 16.4, Firefox on a phone, a browser with no H.264.
 */
import { writeMp4, type FilmColour, type FilmPart } from "./mp4";

export const FILM = { width: 1080, height: 1920, fps: 30 } as const;
/** A story is made again by whoever shows it, so it is sent better than it will be seen. Eight seconds of this is eight megabytes at the very most. */
const BITS = 8_000_000;
/** High, main, then the plainest, each at the first level that holds this size. */
const KINDS = ["avc1.640028", "avc1.4d0028", "avc1.42e028"] as const;
/** Pictures waiting for the encoder. A phone holds eight megabytes for each. */
const WAITING = 3;
/** The longest one picture may take before it is given up. */
const STUCK_MS = 15_000;

const PRIMARIES: Record<string, number> = { bt709: 1, bt470bg: 5, smpte170m: 6, bt2020: 9, smpte432: 12 };
const TRANSFER: Record<string, number> = { bt709: 1, smpte170m: 6, "iec61966-2-1": 13 };
const MATRIX: Record<string, number> = { bt709: 1, bt470bg: 5, smpte170m: 6, "bt2020-ncl": 9 };
function colourOf(space: VideoColorSpaceInit | undefined): FilmColour | undefined {
  const primaries = PRIMARIES[space?.primaries ?? ""], transfer = TRANSFER[space?.transfer ?? ""], matrix = MATRIX[space?.matrix ?? ""];
  return primaries && transfer && matrix ? { primaries, transfer, matrix, full: Boolean(space?.fullRange) } : undefined;
}

/** Settings this phone says it can keep, or `null`: then the last picture is the way. */
async function filmKind(): Promise<VideoEncoderConfig | null> {
  if (typeof VideoEncoder !== "function" || typeof VideoFrame !== "function") return null;
  for (const codec of KINDS) {
    const wanted: VideoEncoderConfig = { codec, width: FILM.width, height: FILM.height, framerate: FILM.fps, bitrate: BITS, avc: { format: "avc" } };
    try { if ((await VideoEncoder.isConfigSupported(wanted)).supported) return wanted; } catch { /* the next, plainer one */ }
  }
  return null;
}

const breath = () => new Promise<void>(done => { setTimeout(done, 0); });

/**
 * `draw` paints the moment `ms` onto `on`. `null` when it cannot be made or
 * was called off, never half a film; `because` says which, for whoever tries a phone.
 */
export async function makeFilm(on: HTMLCanvasElement, draw: (ms: number) => void, lastsMs: number, off: AbortSignal, because: (why: string) => void = () => undefined): Promise<Blob | null> {
  const kind = await filmKind();
  if (!kind) because(typeof VideoEncoder === "function" ? "no H.264 at this size" : "no VideoEncoder");
  if (!kind || off.aborted) return null;
  const parts: FilmPart[] = [], count = Math.round((lastsMs / 1000) * FILM.fps);
  let setup: Uint8Array | null = null, colour: FilmColour | undefined, broke = false;
  const encoder = new VideoEncoder({
    output: (chunk, about) => {
      const bytes = new Uint8Array(chunk.byteLength);
      chunk.copyTo(bytes);
      parts.push({ bytes, at: chunk.timestamp, key: chunk.type === "key" });
      const said = about?.decoderConfig;
      if (said?.description && !setup) {
        const from = said.description as ArrayBuffer | ArrayBufferView;
        setup = ArrayBuffer.isView(from) ? new Uint8Array(from.buffer, from.byteOffset, from.byteLength).slice() : new Uint8Array(from).slice();
        colour = colourOf(said.colorSpace);
      }
    },
    error: error => { broke = true; because(String(error)); },
  });
  try {
    encoder.configure(kind);
    for (let i = 0; i < count; i++) {
      draw((i * 1000) / FILM.fps);
      const picture = new VideoFrame(on, { timestamp: Math.round((i * 1e6) / FILM.fps), duration: Math.round(1e6 / FILM.fps), alpha: "discard" });
      try { encoder.encode(picture, { keyFrame: i % FILM.fps === 0 }); } finally { picture.close(); }
      /* A breath after every picture keeps the page under a finger alive. */
      const since = performance.now();
      do {
        await breath();
        if (off.aborted || broke) return null;
        if (performance.now() - since > STUCK_MS) { because(`stuck at picture ${i} of ${count}`); return null; }
      } while (encoder.encodeQueueSize > WAITING);
    }
    await Promise.race([encoder.flush(), new Promise(done => { setTimeout(done, STUCK_MS); })]);
    if (off.aborted || broke) return null;
    if (setup && parts.length === count) return writeMp4({ ...FILM, setup, colour, parts });
    because(`${parts.length} of ${count} pictures came back${setup ? "" : ", with no settings"}`);
    return null;
  } catch (error) {
    because(String(error));
    return null;
  } finally {
    if (encoder.state !== "closed") encoder.close();
  }
}
