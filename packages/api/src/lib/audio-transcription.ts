import { createHash } from 'node:crypto';
import { parseBuffer } from 'music-metadata';
import { z } from 'zod';
import { webmOpusDurationBound } from './webm-audio-duration.js';
import {fetchModelWithTimeout,getUnstreamedModelTimeoutMs,ModelRequestTimeoutError} from './gemini-http.js';
import {recordModelUsage} from './model-usage.js';
import {buildOpenRouterHeaders,GOOGLE_AI_STUDIO_ROUTING,getOpenRouterApiKey,openRouterPrivacyPreferences} from './openrouter-http.js';

export const AUDIO_TRANSCRIPTION_MODEL = 'google/gemini-3.5-transcribe';
// Base64 plus JSON stays below the provider's 20 MB inline request limit.
// Oversized originals remain playable; this limit is not an upload limit.
export const MAX_TRANSCRIPTION_BYTES = 12 * 1024 * 1024;
/** Live dictation sends raw audio bytes directly to the API Lambda Function URL,
 * which base64-encodes binary events under AWS's 6 MiB synchronous invocation
 * ceiling. 4 MiB raw (~5.33 MiB framed) stays safely beneath it and covers the
 * full five-minute 64 kbps recording cap with headroom. */
export const MAX_LIVE_TRANSCRIPTION_BYTES = 4 * 1024 * 1024;
/** Synchronous `/api/audio/transcribe` must finish well inside the 60s API
 * Lambda / CloudFront ceiling so timeouts refund allowance cleanly. */
export const LIVE_TRANSCRIPTION_TIMEOUT_MS = 45_000;
export const MAX_TRANSCRIPTION_SECONDS = 300;
export const MAX_TRANSCRIPT_CHARS = 16_000;
/** Conservative upper bound (320 kbps = 40,000 B/s) for compressed voice
 * containers (MP4/AAC, MP3, Ogg). Legitimate voice clips (<=320 kbps) never
 * inflate, while a forged-header 4 MiB clip claiming 1s is floored to ~105s. */
const MAX_PLAUSIBLE_COMPRESSED_BYTES_PER_SEC = 40_000;
const MAX_MP4_TRUN_SAMPLES = 1_000_000;

export class AudioTranscriptionError extends Error {
  constructor(readonly code: string, readonly transient: boolean) {
    super(code); this.name = 'AudioTranscriptionError';
  }
}

function audioMime(bytes: Uint8Array): string | null {
  const head = Buffer.from(bytes.buffer, bytes.byteOffset, Math.min(bytes.byteLength, 16));
  if (head.toString('ascii', 0, 4) === 'RIFF' && head.toString('ascii', 8, 12) === 'WAVE') return 'audio/wav';
  if (head.length >= 4 && head.readUInt32BE(0) === 0x1a45dfa3) return 'audio/webm';
  if (head.toString('ascii', 0, 4) === 'OggS') return 'audio/ogg';
  if (head.toString('ascii', 4, 8) === 'ftyp') return 'audio/mp4';
  if (head.toString('ascii', 0, 3) === 'ID3' || (head[0] === 0xff && ((head[1] ?? 0) & 0xe0) === 0xe0 && ((head[1] ?? 0) & 6) !== 0)) return 'audio/mpeg';
  return null;
}

function walkIsoBmffBoxes(
  buf: Buffer,
  start: number,
  end: number,
  visit: (type: string, bodyStart: number, bodyEnd: number) => void,
): void {
  let offset = start;
  while (offset + 8 <= end) {
    const rawSize = buf.readUInt32BE(offset);
    const type = buf.toString('ascii', offset + 4, offset + 8);
    let headerSize = 8;
    let boxSize = rawSize;
    if (rawSize === 1) {
      if (offset + 16 > end) return;
      const high = buf.readUInt32BE(offset + 8);
      const low = buf.readUInt32BE(offset + 12);
      boxSize = high * 0x1_0000_0000 + low;
      headerSize = 16;
    } else if (rawSize === 0) {
      boxSize = end - offset;
    }
    if (!Number.isSafeInteger(boxSize) || boxSize < headerSize || offset + boxSize > end) return;
    visit(type, offset + headerSize, offset + boxSize);
    offset += boxSize;
  }
}

function readUInt64AsNumber(buf: Buffer, offset: number): number {
  return buf.readUInt32BE(offset) * 0x1_0000_0000 + buf.readUInt32BE(offset + 4);
}

/**
 * Fallback ISO-BMFF (MP4/fMP4) audio duration reader for iOS Safari / WKWebView
 * MediaRecorder fragments whose `trun` boxes rely on `mvex/trex` default sample
 * duration (which `music-metadata`'s MP4Parser throws on).
 * Rejects any container with a video track or without a verified `soun` track.
 */
function parseMp4AudioFallback(bytes: Uint8Array): { durationSeconds: number } | null {
  const buf = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let hasVideo = false;
  let mvhdTimescale = 0;
  let mvhdDuration = 0;
  const audioTracks = new Map<number, { timescale: number; mdhdDuration: number }>();
  const trexDefaultDuration = new Map<number, number>();
  const fragmentDurationByTrack = new Map<number, number>();
  let totalTrunSamples = 0;
  let malformed = false;

  walkIsoBmffBoxes(buf, 0, buf.length, (type, bodyStart, bodyEnd) => {
    if (malformed) return;
    if (type === 'moov') {
      walkIsoBmffBoxes(buf, bodyStart, bodyEnd, (moovType, mStart, mEnd) => {
        if (moovType === 'mvhd') {
          if (mStart + 20 > mEnd) return;
          const version = buf[mStart]!;
          if (version === 0 && mStart + 20 <= mEnd) {
            mvhdTimescale = buf.readUInt32BE(mStart + 12);
            mvhdDuration = buf.readUInt32BE(mStart + 16);
          } else if (version === 1 && mStart + 32 <= mEnd) {
            mvhdTimescale = buf.readUInt32BE(mStart + 20);
            mvhdDuration = readUInt64AsNumber(buf, mStart + 24);
          }
        } else if (moovType === 'trak') {
          let trackId = 0;
          let handlerType = '';
          let timescale = 0;
          let mdhdDuration = 0;
          walkIsoBmffBoxes(buf, mStart, mEnd, (trakType, tStart, tEnd) => {
            if (trakType === 'tkhd') {
              const version = tStart < tEnd ? buf[tStart]! : 255;
              if (version === 0 && tStart + 16 <= tEnd) trackId = buf.readUInt32BE(tStart + 12);
              else if (version === 1 && tStart + 24 <= tEnd) trackId = buf.readUInt32BE(tStart + 20);
            } else if (trakType === 'mdia') {
              walkIsoBmffBoxes(buf, tStart, tEnd, (mdiaType, dStart, dEnd) => {
                if (mdiaType === 'hdlr' && dStart + 12 <= dEnd) {
                  handlerType = buf.toString('ascii', dStart + 8, dStart + 12);
                } else if (mdiaType === 'mdhd') {
                  const version = dStart < dEnd ? buf[dStart]! : 255;
                  if (version === 0 && dStart + 20 <= dEnd) {
                    timescale = buf.readUInt32BE(dStart + 12);
                    mdhdDuration = buf.readUInt32BE(dStart + 16);
                  } else if (version === 1 && dStart + 32 <= dEnd) {
                    timescale = buf.readUInt32BE(dStart + 20);
                    mdhdDuration = readUInt64AsNumber(buf, dStart + 24);
                  }
                }
              });
            }
          });
          if (handlerType === 'vide') hasVideo = true;
          else if (handlerType === 'soun' && trackId > 0 && timescale > 0) {
            audioTracks.set(trackId, { timescale, mdhdDuration });
          }
        } else if (moovType === 'mvex') {
          walkIsoBmffBoxes(buf, mStart, mEnd, (mvexType, xStart, xEnd) => {
            if (mvexType === 'trex' && xStart + 20 <= xEnd) {
              const trackId = buf.readUInt32BE(xStart + 4);
              const defaultSampleDuration = buf.readUInt32BE(xStart + 12);
              if (trackId > 0 && defaultSampleDuration > 0) {
                trexDefaultDuration.set(trackId, defaultSampleDuration);
              }
            }
          });
        }
      });
    } else if (type === 'moof') {
      walkIsoBmffBoxes(buf, bodyStart, bodyEnd, (moofType, fStart, fEnd) => {
        if (moofType !== 'traf' || malformed) return;
        let trackId = 0;
        let tfhdDefaultDuration = 0;
        walkIsoBmffBoxes(buf, fStart, fEnd, (trafType, rStart, rEnd) => {
          if (malformed) return;
          if (trafType === 'tfhd' && rStart + 8 <= rEnd) {
            const flags = buf.readUInt32BE(rStart) & 0xffffff;
            trackId = buf.readUInt32BE(rStart + 4);
            let pos = rStart + 8;
            if (flags & 0x000001) pos += 8;
            if (flags & 0x000002) pos += 4;
            if ((flags & 0x000008) && pos + 4 <= rEnd) {
              tfhdDefaultDuration = buf.readUInt32BE(pos);
            }
          } else if (trafType === 'trun' && rStart + 8 <= rEnd) {
            const flags = buf.readUInt32BE(rStart) & 0xffffff;
            const sampleCount = buf.readUInt32BE(rStart + 4);
            totalTrunSamples += sampleCount;
            if (totalTrunSamples > MAX_MP4_TRUN_SAMPLES) {
              malformed = true;
              return;
            }
            let pos = rStart + 8;
            if (flags & 0x000001) pos += 4;
            if (flags & 0x000004) pos += 4;
            const hasDur = Boolean(flags & 0x000100);
            const hasSize = Boolean(flags & 0x000200);
            const hasFlags = Boolean(flags & 0x000400);
            const hasCts = Boolean(flags & 0x000800);
            const stride = (hasDur ? 4 : 0) + (hasSize ? 4 : 0) + (hasFlags ? 4 : 0) + (hasCts ? 4 : 0);
            if (pos + sampleCount * stride > rEnd) {
              malformed = true;
              return;
            }
            let units = 0;
            if (hasDur) {
              for (let i = 0; i < sampleCount; i += 1) {
                units += buf.readUInt32BE(pos + i * stride);
              }
            } else {
              const def = tfhdDefaultDuration || trexDefaultDuration.get(trackId) || 0;
              units = sampleCount * def;
            }
            if (trackId > 0 && units > 0) {
              fragmentDurationByTrack.set(trackId, (fragmentDurationByTrack.get(trackId) ?? 0) + units);
            }
          }
        });
      });
    }
  });

  if (malformed || hasVideo || audioTracks.size === 0) return null;

  let bestDuration = 0;
  for (const [trackId, info] of audioTracks.entries()) {
    const fragUnits = fragmentDurationByTrack.get(trackId) ?? 0;
    const candidate =
      fragUnits > 0
        ? fragUnits / info.timescale
        : info.mdhdDuration > 0
          ? info.mdhdDuration / info.timescale
          : 0;
    if (candidate > bestDuration) bestDuration = candidate;
  }
  if (bestDuration <= 0 && mvhdTimescale > 0 && mvhdDuration > 0) {
    bestDuration = mvhdDuration / mvhdTimescale;
  }
  if (!Number.isFinite(bestDuration) || bestDuration <= 0) return null;
  return { durationSeconds: bestDuration };
}

/** Inspect bytes, not a filename or client duration, before any paid request.
 * Unknown duration is not permission to submit an unbounded recording. */
export async function inspectTranscriptionAudio(bytes: Uint8Array, declaredType: string) {
  if (!bytes.length) throw new AudioTranscriptionError('audio_empty', false);
  if (bytes.length > MAX_TRANSCRIPTION_BYTES) throw new AudioTranscriptionError('audio_too_large_to_transcribe', false);
  const mimeType = audioMime(bytes);
  const declared = declaredType
    .split(';')[0]!
    .trim()
    .toLowerCase()
    .replace(/^audio\/x-wav$/, 'audio/wav')
    .replace(/^audio\/(?:x-)?m4a$/, 'audio/mp4');
  if (!mimeType || mimeType !== declared) throw new AudioTranscriptionError('audio_format_mismatch', false);
  let durationSeconds: number | undefined;
  let durationIsUpperBound = false;
  let metadata: Awaited<ReturnType<typeof parseBuffer>> | null = null;
  try {
    metadata = await parseBuffer(bytes, { mimeType, size: bytes.length }, { duration: true, skipCovers: true });
  } catch {
    if (mimeType === 'audio/mp4') {
      const fallback = parseMp4AudioFallback(bytes);
      if (fallback) {
        durationSeconds = fallback.durationSeconds;
      } else {
        throw new AudioTranscriptionError('audio_unreadable', false);
      }
    } else {
      throw new AudioTranscriptionError('audio_unreadable', false);
    }
  }
  if (metadata) {
    if (metadata.format.hasVideo || metadata.format.hasAudio === false) throw new AudioTranscriptionError('audio_unreadable', false);
    durationSeconds = metadata.format.duration;
    if (mimeType === 'audio/webm') {
      if (metadata.format.container !== 'EBML/webm' || metadata.format.hasVideo ||
        !metadata.format.trackInfo.length || metadata.format.trackInfo.some(track => track.type !== 2 || track.codecName !== 'OPUS')) {
        throw new AudioTranscriptionError('audio_unreadable', false);
      }
      try { durationSeconds = webmOpusDurationBound(bytes); durationIsUpperBound = true; }
      catch { throw new AudioTranscriptionError('audio_duration_unknown', false); }
    } else if (mimeType === 'audio/mp4' && (!Number.isFinite(durationSeconds) || !durationSeconds || durationSeconds <= 0)) {
      const fallback = parseMp4AudioFallback(bytes);
      if (fallback) durationSeconds = fallback.durationSeconds;
    }
    if (!metadata.format.codec && mimeType !== 'audio/mp4') {
      throw new AudioTranscriptionError('audio_duration_unknown', false);
    }
  }
  if (!Number.isFinite(durationSeconds) || !durationSeconds || durationSeconds <= 0) {
    throw new AudioTranscriptionError('audio_duration_unknown', false);
  }
  if (mimeType === 'audio/mp4' || mimeType === 'audio/mpeg' || mimeType === 'audio/ogg') {
    const byteFloorSeconds = bytes.length / MAX_PLAUSIBLE_COMPRESSED_BYTES_PER_SEC;
    if (byteFloorSeconds > durationSeconds) {
      durationSeconds = byteFloorSeconds;
      durationIsUpperBound = true;
    }
  }
  // Allow the recorder's final encoder frame beyond the five-minute timer.
  if (durationSeconds > MAX_TRANSCRIPTION_SECONDS + 1) throw new AudioTranscriptionError('audio_too_long', false);
  return { mimeType, durationSeconds, durationIsUpperBound, audioHash: createHash('sha256').update(bytes).digest('hex') };
}

const audioFormats:Record<string,string>={
  'audio/wav':'wav',
  'audio/mpeg':'mp3',
  'audio/mp4':'m4a',
  'audio/ogg':'ogg',
  'audio/webm':'webm',
};
/* `text` is always present; the rest says a 200 was not a whole answer. */
const heardSchema=z.object({text:z.string(),error:z.unknown().optional(),finish_reason:z.string().nullish()});

/** One request to the transcription road, pinned to its one reviewed provider.
 * A transcription model takes no instructions: words spoken to it are only
 * ever written down. It is sent nothing but the sound, so nothing it does not
 * support can leave the pinned route without a provider. */
export async function hearSpeech(input:{
  bytes:Uint8Array; format:string; label:string; apiKey:string; fetchFn?:typeof fetch; signal?:AbortSignal; timeoutMs?:number;
}):Promise<string>{
  const started=performance.now();
  const effectiveTimeoutMs = input.timeoutMs ?? getUnstreamedModelTimeoutMs();
  let response:Response;
  try{
    response=await fetchModelWithTimeout(input.fetchFn??fetch,'https://openrouter.ai/api/v1/audio/transcriptions',{
      method:'POST',headers:buildOpenRouterHeaders(input.apiKey),signal:input.signal,redirect:'error',
      body:JSON.stringify({model:AUDIO_TRANSCRIPTION_MODEL,
        input_audio:{data:Buffer.from(input.bytes).toString('base64'),format:input.format},
        response_format:'json',provider:{...GOOGLE_AI_STUDIO_ROUTING,...openRouterPrivacyPreferences()}}),
    },effectiveTimeoutMs,input.timeoutMs);
  }catch(error){
    recordModelUsage('openrouter',input.label,null,performance.now()-started,'unknown');
    if(input.signal?.aborted)throw new AudioTranscriptionError('transcription_canceled',false);
    if(error instanceof ModelRequestTimeoutError||(error instanceof DOMException&&error.name==='AbortError'))throw new AudioTranscriptionError('transcription_timeout',true);
    throw error instanceof AudioTranscriptionError?error:new AudioTranscriptionError('transcription_openrouter_failed',true);
  }
  const body:unknown=await response.json().catch(()=>null);
  recordModelUsage('openrouter',input.label,body,performance.now()-started,response.ok?'received':'http_error');
  // The status only: a provider's body can quote what was said.
  if(!response.ok)throw new AudioTranscriptionError(`transcription_http_${response.status}`,response.status===408||response.status===429||response.status>=500);
  if(input.signal?.aborted)throw new AudioTranscriptionError('transcription_canceled',false);
  const heard=heardSchema.safeParse(body);
  if(!heard.success||heard.data.error!=null)throw new AudioTranscriptionError('transcription_invalid_output',true);
  if(heard.data.finish_reason==='content_filter')throw new AudioTranscriptionError('transcription_blocked',false);
  if(heard.data.finish_reason&&heard.data.finish_reason!=='stop')throw new AudioTranscriptionError('transcription_invalid_output',true);
  return heard.data.text.trim();
}

/** Takes the recording's length from what its owner may have written out, or
 * throws a hold. What it returns gives the length back. */
export type ReserveTranscription=(seconds:number)=>Promise<()=>Promise<void>>;

/** One bounded attempt. The worker owns retries and failure codes stay closed. */
export async function transcribeAudio(input: {
  bytes: Uint8Array; contentType: string; openRouterApiKey?:string; fetchFn?: typeof fetch; signal?: AbortSignal; reserve?:ReserveTranscription; timeoutMs?:number;
}) {
  const media = await inspectTranscriptionAudio(input.bytes, input.contentType);
  const selected=process.env.WAKA_AUDIO_PROVIDER?.trim();
  // Older local launchers may still carry the old provider setting.
  if(selected&&selected!=='openrouter'&&selected!=='gemini')throw new AudioTranscriptionError('transcription_provider_invalid',false);
  if(input.signal?.aborted)throw new AudioTranscriptionError('transcription_canceled',false);
  const apiKey=input.openRouterApiKey??getOpenRouterApiKey();
  if(!apiKey)throw new AudioTranscriptionError('transcription_unconfigured',false);
  // Measured from the bytes above, never from what a client said it was.
  const giveBack=await input.reserve?.(media.durationSeconds);
  let transcript:string;
  try{
    transcript=await hearSpeech({bytes:input.bytes,format:audioFormats[media.mimeType]!,label:'audio transcription',apiKey,fetchFn:input.fetchFn,signal:input.signal,timeoutMs:input.timeoutMs});
  }catch(error){
    // An answer that came back unusable, or was aborted by the client after
    // provider dispatch began, may already have been billed and stays counted.
    const mayHaveBeenBilled=error instanceof AudioTranscriptionError&&['transcription_invalid_output','transcription_blocked','transcription_canceled'].includes(error.code);
    if(!mayHaveBeenBilled)await giveBack?.().catch(()=>undefined);
    throw error;
  }
  if(transcript.length>MAX_TRANSCRIPT_CHARS)throw new AudioTranscriptionError('transcription_invalid_output',true);
  return {...media,model:AUDIO_TRANSCRIPTION_MODEL,transcript};
}
