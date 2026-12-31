/** WHAT THIS MOCKS, AND WHY (gate G6): `fetchFn` supplies provider responses so
 * no audio leaves the machine and no model calls are purchased. Real WAV
 * parsing, request construction, validation and error classification run. */
import { afterEach,describe, expect, it, vi } from 'vitest';
import { readFile } from 'node:fs/promises';
import { AUDIO_TRANSCRIPTION_MODEL, inspectTranscriptionAudio, MAX_TRANSCRIPT_CHARS, MAX_TRANSCRIPTION_BYTES, transcribeAudio } from './audio-transcription.js';

function wave(seconds = 1): Uint8Array {
  const bytes = Buffer.alloc(44 + seconds * 16000 * 2);
  bytes.write('RIFF'); bytes.writeUInt32LE(bytes.length - 8, 4); bytes.write('WAVEfmt ', 8);
  bytes.writeUInt32LE(16, 16); bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(16000, 24); bytes.writeUInt32LE(32000, 28); bytes.writeUInt16LE(2, 32);
  bytes.writeUInt16LE(16, 34); bytes.write('data', 36); bytes.writeUInt32LE(bytes.length - 44, 40);
  return bytes;
}
const response = (text: unknown, more: Record<string, unknown> = {}) => new Response(JSON.stringify({
  text, usage: { seconds: 1, input_tokens: 25, output_tokens: 5, cost: 0.0001 }, ...more,
}), { headers: { 'Content-Type': 'application/json' } });
const run = (fetchFn: typeof fetch, extra: Partial<Parameters<typeof transcribeAudio>[0]> = {}) =>
  transcribeAudio({ bytes: wave(), contentType: 'audio/wav', openRouterApiKey: 'test-key', fetchFn, ...extra });
afterEach(()=>vi.unstubAllEnvs());

describe('bounded transcription', () => {
  it('dispatches the configured OR transcription only after actual audio inspection',async()=>{
    vi.stubEnv('WAKA_AUDIO_PROVIDER','openrouter');const fetchFn=vi.fn<typeof fetch>().mockResolvedValue(response('여백을 남겨요. Leave room.'));
    const result=await run(fetchFn,{openRouterApiKey:'SYNTHETIC_OR'});expect(result).toMatchObject({model:'google/gemini-3.5-transcribe',transcript:'여백을 남겨요. Leave room.',durationSeconds:1});
    expect(String(fetchFn.mock.calls[0][0])).toBe('https://openrouter.ai/api/v1/audio/transcriptions');expect(fetchFn).toHaveBeenCalledOnce();
    fetchFn.mockClear();await expect(run(fetchFn,{bytes:Buffer.from('not audio'),openRouterApiKey:'SYNTHETIC_OR'})).rejects.toMatchObject({transient:false});expect(fetchFn).not.toHaveBeenCalled();
  });
  it('accepts a real MediaRecorder WebM without a declared container duration', async () => {
    const bytes = await readFile(new URL('../../test/fixtures/audio/browser-tone.webm', import.meta.url));
    const inspected = await inspectTranscriptionAudio(bytes, 'audio/webm;codecs=opus');
    expect(inspected.durationIsUpperBound).toBe(true);
    expect(inspected.durationSeconds).toBeGreaterThan(0);
    expect(inspected.durationSeconds).toBeLessThan(301);
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(response(''));
    expect((await run(fetchFn, { bytes, contentType: 'audio/webm;codecs=opus' })).transcript).toBe('');
    const body=JSON.parse(String(fetchFn.mock.calls[0]![1]?.body));
    expect(body.input_audio).toEqual({format:'webm',data:bytes.toString('base64')});
  });
  it('measures actual audio and preserves language without merging it with authored text', async () => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(response('여백을 남기자. Leave room to think.'));
    const result = await run(fetchFn);
    expect(result).toMatchObject({ model: AUDIO_TRANSCRIPTION_MODEL, durationSeconds: 1, mimeType: 'audio/wav', transcript: '여백을 남기자. Leave room to think.' });
    expect(result.audioHash).toMatch(/^[0-9a-f]{64}$/);
    const [url, init] = fetchFn.mock.calls[0]!;
    expect(String(url)).not.toContain('test-key');
    expect(init?.headers).toMatchObject({ Authorization: 'Bearer test-key' });
    expect(init?.headers).not.toHaveProperty('x-goog-api-key');
    const sent = JSON.parse(String(init?.body));
    // The whole request: one more field the route does not support would leave it no provider.
    expect(sent).toEqual({ model: AUDIO_TRANSCRIPTION_MODEL, response_format: 'json',
      input_audio: { data: Buffer.from(wave()).toString('base64'), format: 'wav' },
      provider: { only: ['google-ai-studio'], order: ['google-ai-studio'], allow_fallbacks: false, require_parameters: true, data_collection: 'deny' } });
    expect(fetchFn).toHaveBeenCalledOnce();
  });
  it('keeps no-speech distinct from malformed or truncated output', async () => {
    expect((await run(vi.fn<typeof fetch>().mockResolvedValue(response('')))).transcript).toBe('');
    for (const invalid of [response('partial', { finish_reason: 'length' }), response('partial', { error: { message: 'x' } }), response(123), new Response('not json'), response('x'.repeat(MAX_TRANSCRIPT_CHARS + 1))]) {
      await expect(run(vi.fn<typeof fetch>().mockResolvedValue(invalid))).rejects.toMatchObject({ transient: true });
    }
  });
  it('rejects spoofed, empty, oversized and overlong audio before spending a call', async () => {
    const fetchFn = vi.fn<typeof fetch>();
    for (const extra of [
      { bytes: new Uint8Array() }, { bytes: Buffer.from('<html>not audio</html>') },
      { contentType: 'audio/webm' }, { bytes: new Uint8Array(MAX_TRANSCRIPTION_BYTES + 1) },
      { bytes: wave(302) },
    ]) await expect(run(fetchFn, extra)).rejects.toMatchObject({ transient: false });
    expect(fetchFn).not.toHaveBeenCalled();
    expect((await inspectTranscriptionAudio(wave(), 'audio/x-wav')).durationSeconds).toBe(1);
    const ftypStub = Buffer.from('\x00\x00\x00\x18ftypM4A \x00\x00\x00\x00M4A ', 'latin1');
    await expect(inspectTranscriptionAudio(ftypStub, 'audio/x-m4a')).rejects.toMatchObject({ code: 'audio_unreadable', transient: false });
    await expect(inspectTranscriptionAudio(ftypStub, 'audio/m4a')).rejects.toMatchObject({ code: 'audio_unreadable', transient: false });
    await expect(inspectTranscriptionAudio(ftypStub, 'audio/webm')).rejects.toMatchObject({ code: 'audio_format_mismatch', transient: false });
  });
  it.each([[429, true], [503, true], [408, true], [400, false], [403, false]])('classifies HTTP %s without copying provider data', async (status, transient) => {
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(new Response('private audio words and test-key', { status: status as number }));
    await expect(run(fetchFn)).rejects.toMatchObject({ code: `transcription_http_${status}`, message: `transcription_http_${status}`, transient });
    expect(fetchFn).toHaveBeenCalledOnce();
  });
  it('does not call a provider with missing credentials or canceled work', async () => {
    const fetchFn = vi.fn<typeof fetch>();
    await expect(run(fetchFn, { openRouterApiKey: '' })).rejects.toMatchObject({ code: 'transcription_unconfigured' });
    await expect(run(fetchFn, { signal: AbortSignal.abort() })).rejects.toMatchObject({ code: 'transcription_canceled' });
    expect(fetchFn).not.toHaveBeenCalled();
  });
  it('does not turn a safety refusal into a transcript', async () => {
    await expect(run(vi.fn<typeof fetch>().mockResolvedValue(response('not a transcript', { finish_reason: 'content_filter' })))).rejects.toMatchObject({ code: 'transcription_blocked', transient: false });
  });
  it('counts the length it measured before sending, and gives it back only when nothing was paid for', async () => {
    const giveBack = vi.fn(async () => undefined), reserve = vi.fn(async () => giveBack);
    const answers = (value: Response | Error) => vi.fn<typeof fetch>().mockImplementation(async () => { if (value instanceof Error) throw value; return value; });
    await run(answers(response('words')), { bytes: wave(2), reserve });
    expect(reserve).toHaveBeenCalledWith(2); expect(giveBack).not.toHaveBeenCalled();
    await expect(run(answers(response(123)), { reserve })).rejects.toMatchObject({ code: 'transcription_invalid_output' });
    expect(giveBack).not.toHaveBeenCalled();
    await expect(run(answers(new Response('', { status: 503 })), { reserve })).rejects.toMatchObject({ code: 'transcription_http_503' });
    await expect(run(answers(new Error('private host')), { reserve })).rejects.toMatchObject({ code: 'transcription_openrouter_failed', message: 'transcription_openrouter_failed', transient: true });
    expect(giveBack).toHaveBeenCalledTimes(2);
  });
  it('sends nothing when the length is refused, and measures nothing for unreadable sound', async () => {
    const fetchFn = vi.fn<typeof fetch>(), held = new Error('held'), reserve = vi.fn(async () => { throw held; });
    await expect(run(fetchFn, { reserve })).rejects.toBe(held);
    reserve.mockClear();
    await expect(run(fetchFn, { bytes: Buffer.from('not audio'), reserve })).rejects.toMatchObject({ transient: false });
    expect(reserve).not.toHaveBeenCalled(); expect(fetchFn).not.toHaveBeenCalled();
  });
});
