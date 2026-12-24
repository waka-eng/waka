/**
 * ANY RECORDING, AS PLAIN SOUND (goal `the-week-comes-home`, plan F3). The
 * server finds the half minute around a mark by counting bytes, so a talk
 * is sent as 16 kHz, 16-bit, one-channel WAV whatever the recorder made. The
 * browser does the converting; an hour is about 115 MB. The numbers match
 * `lib/talk-recordings.ts` on the server.
 */
const RATE = 16_000, HEADER = 44, MAX_SECONDS = 3 * 60 * 60;

/** What a recorder makes: sound, or a phone's video of the talk. */
export const TALK_ACCEPT = "audio/*,video/mp4";

export interface TalkSound { wav: Blob; seconds: number }

/** Whole seconds only: the last part of one is dropped. */
export function plainSound(channels: readonly Float32Array[]): TalkSound {
  const seconds = Math.floor((channels[0]?.length ?? 0) / RATE);
  if (!seconds || seconds > MAX_SECONDS) throw new Error("talk_length");
  const samples = seconds * RATE, bytes = new DataView(new ArrayBuffer(HEADER + samples * 2));
  const word = (at: number, text: string) => { for (let i = 0; i < text.length; i += 1) bytes.setUint8(at + i, text.charCodeAt(i)); };
  word(0, "RIFF"); bytes.setUint32(4, 36 + samples * 2, true); word(8, "WAVEfmt ");
  bytes.setUint32(16, 16, true); bytes.setUint16(20, 1, true); bytes.setUint16(22, 1, true); bytes.setUint32(24, RATE, true);
  bytes.setUint32(28, RATE * 2, true); bytes.setUint16(32, 2, true); bytes.setUint16(34, 16, true); word(36, "data"); bytes.setUint32(40, samples * 2, true);
  for (let i = 0; i < samples; i += 1) {
    let sum = 0;
    for (const channel of channels) sum += channel[i] ?? 0;
    bytes.setInt16(HEADER + i * 2, Math.max(-1, Math.min(1, sum / channels.length)) * 32_767, true);
  }
  return { wav: new Blob([bytes.buffer as ArrayBuffer], { type: "audio/wav" }), seconds };
}

export async function readTalkSound(file: Blob): Promise<TalkSound> {
  const sound = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await file.arrayBuffer());
  return plainSound(Array.from({ length: sound.numberOfChannels }, (_, at) => sound.getChannelData(at)));
}
