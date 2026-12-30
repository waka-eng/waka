// @vitest-environment jsdom
/**
 * A TRANSCRIPT, AS TIMED LINES (goal `the-week-comes-home`, plan F3). Each
 * format the page takes gives the same seconds and words; the names over them
 * tell people apart on the page, and none is in what is sent; a file with no times is refused; a hostile file costs little.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The reader is pure. Every word
 * and name here is invented, and the Tiro shapes are written by hand from its
 * docs: no real Tiro file has been seen.
 */
import { expect, it } from 'vitest';

import { isTranscript, linesToSend, readTalkTranscript, readTranscript, TranscriptTimesError, voiceOf } from '../src/lib/talk-transcript';

const lines = (file: string) => linesToSend(readTranscript(file), null).map(({ from, to, text }) => ({ from, to, text }));
const said = (file: string) => readTranscript(file).lines.map((line) => [line.voice ?? null, line.text]);
const plain = (file: string) => lines(file).map((line) => [line.from, line.text]);
const NAMES = /하늘봄|Rowan|Speaker|화자/;

it('Markdown with a time over each paragraph', () => {
  const file = '# 첫 강연\n\n**Participants**: Rowan Vale, 하늘봄\n\n### 00:12\n\n**Rowan Vale**: Small teams learn fast.\n**하늘봄**: 왜 그런가요?\n\n### 01:02:05\n\n**Rowan Vale:** Because they talk.\n---\n';
  expect(plain(file)).toEqual([[12, 'Small teams learn fast.'], [46, '왜 그런가요?'], [3725, 'Because they talk.']]);
});
it('Markdown with the name and the time together', () => {
  expect(plain('**[Rowan, 00:00]** Thanks for coming.\n\n**[하늘봄, 00:41]** 질문이 있어요.')).toEqual([[0, 'Thanks for coming.'], [41, '질문이 있어요.']]);
});
it('JSON with clock times: seconds from the first words, and when those were', () => {
  const file = JSON.stringify({ title: 't', participants: ['Rowan'], recordingDurationSeconds: 90, paragraphs: [
    { uuid: 'b', timeFrom: '2027-01-24T01:04:10Z', timeTo: '2027-01-24T01:04:40Z', segments: [{ content: '두 번째 말', speaker: null }] },
    { uuid: 'a', timeFrom: '2027-01-24T01:03:27Z', timeTo: '2027-01-24T01:03:50Z', segments: [{ content: 'First words', speaker: { label: 'A', name: 'Rowan' } }, { content: '이어서', speaker: { label: 'B', name: '하늘봄' } }] },
    { uuid: 'c', timeFrom: null, timeTo: null, segments: [{ content: 'when?', speaker: null }] } ] });
  expect(readTranscript(file).firstSaidAt).toBe(Date.parse('2027-01-24T01:03:27Z'));
  expect(lines(file)).toEqual([{ from: 0, to: 19, text: 'First words' }, { from: 18, to: 23, text: '이어서' }, { from: 43, to: 73, text: '두 번째 말' }]);
});
it('JSON of the notes API, without what is masked', () => {
  const at = (s: string) => ({ timeFrom: `2027-01-24T01:00:${s}+00:00`, timeTo: null });
  expect(plain(JSON.stringify({ nextCursor: null, content: [
    { ...at('00'), locked: false, transcript: { type: 'text/plain', content: 'whole words' }, diarizedSegments: [] },
    { ...at('20'), locked: false, transcript: { type: 'text/plain', content: 'x' }, diarizedSegments: [{ content: '나뉜 말', speaker: { label: 'A', personName: '하늘봄' } }] },
    { ...at('40'), locked: true, transcript: { type: 'text/plain', content: '****' } } ] }))).toEqual([[0, 'whole words'], [20, '나뉜 말']]);
});
it('SRT and WebVTT', () => {
  expect(lines('1\r\n00:00:05,200 --> 00:00:08,900\r\nRowan: Start small\r\nand stay small\r\n\r\n2\r\n00:01:00,000 --> 00:01:04,000\r\n- 하늘봄: 2027\r\n'))
    .toEqual([{ from: 5, to: 8, text: 'Start small and stay small' }, { from: 60, to: 64, text: '2027' }]);
  expect(plain('WEBVTT\n\nNOTE made up\n\n00:05.000 --> 00:08.000 align:start\n<v Rowan>Start <i>small</i></v>\n2\n00:09.000 --> 00:12.000\n크게 끝내요')).toEqual([[5, 'Start small'], [9, '크게 끝내요']]);
});
it('plain text whose lines start with a time', () => {
  expect(plain('[00:05] Speaker 1: hello there\n[00:09] 화자 2：안녕하세요\n[75:10] 끝')).toEqual([[5, 'hello there'], [9, '안녕하세요'], [4510, '끝']]);
  expect(plain('00:05 하늘봄\n먼저 이야기할게요.\n00:30 - 00:41 Rowan Vale\nThen we wait.\n10:30 is late, I know.\n00:12 is a time I said')).toEqual([[5, '먼저 이야기할게요.'], [30, 'Then we wait.'], [630, 'is late, I know. 00:12 is a time I said']]);
});
it('a short sentence with more under it is words, unless the file writes names there', () => {
  expect(plain('00:01 네 맞아요\n그래서 시작했어요.\n00:09 그다음은 쉬었어요.\n00:20 다시 걸었어요.')[0]).toEqual([1, '네 맞아요 그래서 시작했어요.']);
});
it('no speaker comes through, and a sentence with a colon in it does', () => {
  expect(plain('00:01 http://example.test is it\n00:09 What we learned after ten long years: start')[1]![1]).toBe('What we learned after ten long years: start');
  for (const label of ['Rowan: ', '**Rowan** : ', 'Rowan Vale: ', '화자 3: ', '하늘봄： ', '하늘봄：', '하늘봄:']) expect(JSON.stringify(lines(`00:01 ${label}말이에요\n`))).not.toMatch(NAMES);
});
it('tells people apart in every form that names them, and sends only whether it was the speaker', () => {
  const both = [['Rowan', 'Start small.'], ['하늘봄', '왜 그런가요?'], ['Rowan', 'It is cheap.']];
  for (const file of [
    '### 00:12\n**Rowan**: Start small.\n**하늘봄**: 왜 그런가요?\n### 00:40\n**Rowan**: It is cheap.',
    '**[Rowan, 00:00]** Start small.\n\n**[하늘봄, 00:20]** 왜 그런가요?\n\n**[Rowan, 00:41]** It is cheap.',
    '[00:01] Rowan: Start small.\n[00:09] 하늘봄: 왜 그런가요?\n[00:12] Rowan: It is cheap.',
    '00:01 Rowan\nStart small.\n00:09 하늘봄\n왜 그런가요?\n00:12 Rowan\nIt is cheap.',
    'WEBVTT\n\n00:01.000 --> 00:08.000\n<v Rowan>Start small.</v><v 하늘봄>왜 그런가요?</v>\n\n00:09.000 --> 00:12.000\n<v.loud Rowan>It is cheap.</v>',
    JSON.stringify({ paragraphs: [{ timeFrom: '2027-01-24T01:00:00Z', segments: [{ content: 'Start small.', speaker: { label: 'A', name: 'Rowan' } }, { content: '왜 그런가요?', speaker: '하늘봄' }] }, { timeFrom: '2027-01-24T01:00:40Z', diarizedSegments: [{ content: 'It is cheap.', speaker: { personName: 'Rowan' } }] }] }),
  ]) {
    expect(said(file), file.slice(0, 30)).toEqual(both);
    const read = readTranscript(file), sent = linesToSend(read, voiceOf(read.voices, 'Rowan'));
    expect(sent.map((line) => line.bySpeaker)).toEqual([true, false, true]); expect(JSON.stringify(sent)).not.toMatch(/Rowan|하늘봄|voice/);
  }
  /* the dash of a second person, with no name: nobody knows whose */
  expect(said('1\n00:00:01,000 --> 00:00:04,000\nRowan: Start small.\n- Why?')).toEqual([['Rowan', 'Start small.'], [null, 'Why?']]);
  /* a colon here and there is a way of speaking */
  expect(readTranscript('00:01 우리는 시작했어요.\n00:09 하나: 작게 해요.\n00:12 그게 다예요.').voices).toEqual([]);
});
it('words with no name after a named one are nobody\'s, and nobody who is named loses theirs', () => {
  for (const file of [
    '[00:01] Rowan: Start small.\n\n왜 그런가요?\n[00:09] Rowan: It is cheap.',
    '[00:01] Rowan: Start small.\n왜 그런가요?\n[00:09] Rowan: It is cheap.',
    '**[Rowan, 00:00]** Start small.\n\n왜 그런가요?\n\n**[Rowan, 00:09]** It is cheap.',
    '### 00:01\n**Rowan**: Start small.\n\n왜 그런가요?\n### 00:09\n**Rowan**: It is cheap.',
    '00:01 Rowan\nStart small.\n\n왜 그런가요?\n00:09 Rowan\nIt is cheap.',
    '1\n00:00:01,000 --> 00:00:04,000\nRowan: Start small.\n- 왜 그런가요?\n\n2\n00:00:09,000 --> 00:00:12,000\nRowan: It is cheap.',
  ]) {
    expect(said(file), file.slice(0, 40)).toEqual([['Rowan', 'Start small.'], [null, '왜 그런가요?'], ['Rowan', 'It is cheap.']]);
    expect(linesToSend(readTranscript(file), 'Rowan').map((line) => (line as { bySpeaker?: boolean }).bySpeaker)).toEqual([true, undefined, true]);
  }
  /* one paragraph goes on under the name over it, and so does a named cue in WebVTT */
  expect(said('**[Rowan, 00:00]** Start here.\nStay small.')).toEqual([['Rowan', 'Start here. Stay small.']]);
  expect(said('00:01 Rowan\n\nStart small.\nStay small.\n00:09 하늘봄\n\n네.')).toEqual([['Rowan', 'Start small. Stay small.'], ['하늘봄', '네.']]);
  expect(said('WEBVTT\n\n00:01.000 --> 00:08.000\n<v Rowan>Start\nsmall.</v>\n왜요?')).toEqual([['Rowan', 'Start small.'], [null, '왜요?']]);
});
it('takes a name for the speaker only when it can be nobody else', () => {
  const voices = ['Rowan', '하늘봄', 'Rowan Kim'].map((name) => ({ name, first: '' }));
  expect(voiceOf(voices, '하늘봄 대표')).toBe('하늘봄'); expect(voiceOf(voices, 'Dr. Rowan Kim')).toBe('Rowan Kim'); expect(voiceOf(voices, '')).toBeNull(); expect(voiceOf(voices, 'Row')).toBeNull();
  /* somebody in the room with half of the speaker's name, while the speaker is only "Speaker 1" */
  expect(voiceOf(['Speaker 1', 'Kim'].map((name) => ({ name, first: '' })), 'Kim Park')).toBeNull();
  expect(voiceOf([...voices, { name: '하늘봄 교수', first: '' }], '하늘봄')).toBeNull();
});
it('a line with no end does not last through a break', () => {
  expect(lines('00:00 짧은 말\n30:00 다시 시작해요')[0]!.to).toBeLessThan(40);
});
it('a file with no times is refused, never guessed', () => {
  for (const file of ['', '그냥 글이에요.\n두 번째 줄.', '{"jobId":"j","text":"words with no times"}', '{"paragraphs":[{"timeFrom":null,"segments":[{"content":"a"}]}]}', '{broken', '[1,2]', 'null', '[null]', `00:00 ${'말 '.repeat(4000)}`]) {
    expect(() => readTranscript(file), file.slice(0, 20)).toThrow(TranscriptTimesError);
  }
  expect(() => readTranscript('04:00:00 too long')).toThrow('talk_length');
});
it('a hostile file is read in about the time its size takes', () => {
  const before = performance.now();
  for (const bad of ['<'.repeat(400_000), '- '.repeat(200_000), '*'.repeat(400_000), `[${'a'.repeat(400_000)}`, ' '.repeat(400_000), '#'.repeat(400_000), '['.repeat(100_000), '1:'.repeat(200_000)]) {
    for (const file of [bad, `00:01 ${bad}`, `00:01.000 --> 00:02.000\n${bad}`, `### 00:01\n${bad}`]) try { readTranscript(file); } catch { /* refused is fine */ }
  }
  expect(performance.now() - before).toBeLessThan(4000);
});
it('letters as Windows saves Korean, and files by name or by kind', async () => {
  const file = (bytes: number[]) => ({ size: bytes.length, arrayBuffer: async () => new Uint8Array(bytes).buffer }) as unknown as Blob;
  /* "00:01 가" in the old Korean code, and in UTF-16 */
  expect((await readTalkTranscript(file([0x30, 0x30, 0x3a, 0x30, 0x31, 0x20, 0xb0, 0xa1]))).lines[0]!.text).toBe('가');
  expect((await readTalkTranscript(file([0xff, 0xfe, ...[...'00:01 '].flatMap((c) => [c.charCodeAt(0), 0]), 0x00, 0xac]))).lines[0]!.text).toBe('가');
  await expect(readTalkTranscript({ size: 9 * 1024 * 1024 } as Blob)).rejects.toThrow('talk_length');
  expect(['a.md', 'a.SRT', 'a.vtt', 'a.json', 'a.txt', 'a.m4a', 'a.docx'].map((name) => isTranscript(new File([], name)))).toEqual([true, true, true, true, true, false, false]);
});
