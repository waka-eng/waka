import { createHash } from 'node:crypto';
import { parseBuffer } from 'music-metadata';
import { z } from 'zod';
import { webmOpusDurationBound } from './webm-audio-duration.js';
import {fetchModelWithTimeout,getUnstreamedModelTimeoutMs} from './gemini-http.js';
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
export const MAX_TRANSCRIPTION_SECONDS = 300;
export const MAX_TRANSCRIPT_CHARS = 16_000;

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
  let metadata;
  try { metadata = await parseBuffer(bytes, { mimeType, size: bytes.length }, { duration: true, skipCovers: true }); }
  catch { throw new AudioTranscriptionError('audio_unreadable', false); }
  if (metadata.format.hasVideo || metadata.format.hasAudio === false) throw new AudioTranscriptionError('audio_unreadable', false);
  let durationSeconds = metadata.format.duration;
  let durationIsUpperBound = false;
  if (mimeType === 'audio/webm') {
    if (metadata.format.container !== 'EBML/webm' || metadata.format.hasVideo ||
      !metadata.format.trackInfo.length || metadata.format.trackInfo.some(track => track.type !== 2 || track.codecName !== 'OPUS')) {
      throw new AudioTranscriptionError('audio_unreadable', false);
    }
    try { durationSeconds = webmOpusDurationBound(bytes); durationIsUpperBound = true; }
    catch { throw new AudioTranscriptionError('audio_duration_unknown', false); }
  }
  if (!metadata.format.codec || !Number.isFinite(durationSeconds) || !durationSeconds || durationSeconds <= 0) {
    throw new AudioTranscriptionError('audio_duration_unknown', false);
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
  bytes:Uint8Array; format:string; label:string; apiKey:string; fetchFn?:typeof fetch; signal?:AbortSignal;
}):Promise<string>{
  const started=performance.now();
  let response:Response;
  try{
    response=await fetchModelWithTimeout(input.fetchFn??fetch,'https://openrouter.ai/api/v1/audio/transcriptions',{
      method:'POST',headers:buildOpenRouterHeaders(input.apiKey),signal:input.signal,redirect:'error',
      body:JSON.stringify({model:AUDIO_TRANSCRIPTION_MODEL,
        input_audio:{data:Buffer.from(input.bytes).toString('base64'),format:input.format},
        response_format:'json',provider:{...GOOGLE_AI_STUDIO_ROUTING,...openRouterPrivacyPreferences()}}),
    },getUnstreamedModelTimeoutMs());
  }catch(error){
    recordModelUsage('openrouter',input.label,null,performance.now()-started,'unknown');
    if(input.signal?.aborted)throw new AudioTranscriptionError('transcription_canceled',false);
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
  bytes: Uint8Array; contentType: string; openRouterApiKey?:string; fetchFn?: typeof fetch; signal?: AbortSignal; reserve?:ReserveTranscription;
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
    transcript=await hearSpeech({bytes:input.bytes,format:audioFormats[media.mimeType]!,label:'audio transcription',apiKey,fetchFn:input.fetchFn,signal:input.signal});
  }catch(error){
    // An answer that came back unusable was still paid for, so it stays counted.
    const paid=error instanceof AudioTranscriptionError&&['transcription_invalid_output','transcription_blocked'].includes(error.code);
    if(!paid)await giveBack?.().catch(()=>undefined);
    throw error;
  }
  if(transcript.length>MAX_TRANSCRIPT_CHARS)throw new AudioTranscriptionError('transcription_invalid_output',true);
  return {...media,model:AUDIO_TRANSCRIPTION_MODEL,transcript};
}
