/**
 * Client for `/api/audio` — mirrors `packages/api/src/routes/audio-transcribe.ts`.
 *
 * Sends a short recorded voice clip directly to Gemini 3.5 Transcribe so live
 * dictation automatically handles Korean, English, and mixed Korean/English
 * speech without locking to the UI locale.
 */
import { ApiError, apiPath } from "./http";
import { apiFetch } from "./transport";

/**
 * POST /api/audio/transcribe
 *
 * Streams raw binary audio bytes (WebM/Opus, MP4/AAC, Ogg, WAV) to the pinned
 * Gemini 3.5 Transcribe endpoint and returns the spoken transcript in its
 * original language(s). Empty string means no clear speech was heard.
 */
export async function transcribeSpokenAudio(
  audio: Blob,
  contentType: string,
  signal?: AbortSignal,
): Promise<string> {
  const mime = contentType.trim() || audio.type || "audio/webm";
  let res: Response;
  try {
    res = await apiFetch(apiPath("/audio/transcribe"), {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": mime,
        Accept: "application/json",
      },
      body: audio,
      ...(signal ? { signal } : {}),
    });
  } catch (reason) {
    if (signal?.aborted || (reason instanceof DOMException && reason.name === "AbortError")) {
      throw reason;
    }
    throw new ApiError({
      status: 0,
      message: "Could not transcribe audio: network unreachable",
      unsaid: true,
    });
  }

  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }

  if (!res.ok) {
    const errorBody = (body ?? {}) as { error?: string; code?: string };
    throw new ApiError({
      status: res.status,
      message:
        typeof errorBody.error === "string"
          ? errorBody.error
          : `Could not transcribe audio (HTTP ${res.status}).`,
      unsaid: typeof errorBody.error !== "string",
      code: typeof errorBody.code === "string" ? errorBody.code : undefined,
    });
  }

  if (
    !body ||
    typeof body !== "object" ||
    typeof (body as { transcript?: unknown }).transcript !== "string"
  ) {
    throw new ApiError({
      status: 200,
      code: "invalid_response",
      message: "Could not verify transcription response",
      unsaid: true,
    });
  }

  return (body as { transcript: string }).transcript;
}
