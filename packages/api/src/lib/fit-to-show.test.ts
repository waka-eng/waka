/**
 * What WAKA may hold up in a picture other people see.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Pure checks over invented texts. NOT SHOWN HERE: how many
 * other ways there are to say a hard thing; words are matched, not understood.
 */
import { describe, expect, it } from 'vitest';
import { CHATS, NOT_CHATS } from '../../test/fixtures/chats.js';
import { fitToShow } from './fit-to-show.js';

const fit = (text: string) => fitToShow({ text });
describe('never held up', () => {
  it.each(['죽고 싶다', '진짜 죽고 싶어ㅋㅋ', '다 그만두고 싶다', '그만 살고 싶다', '다 놓고 도망가고 싶다', '사라지고 싶다', '힘들어 죽겠다', '아파 죽겠다', '외로워 죽겠다', '너무 지친다. 너무 지쳤다', '살기 싫다', '오늘도 울었다',
    'I want to die', 'I want to quit everything', 'so tired of everything', 'I can’t do this anymore', 'I hate my life', 'cried on the bus', 'wish I could disappear'])('low, or wanting out: %s', text => expect(fit(text)).toBe(false));
  it.each(['아빠한테 맞았다', '성추행 당했다', '왕따였다', '약을 한 움큼 먹었다', '손목을 그었다', 'he hit me', 'I was raped', 'he touched me', 'I cut my arms', 'bullied again today', 'overdose'])('hurt: %s', text => expect(fit(text)).toBe(false));
  it.each(['항암 끝나고 먹은 국수', '병원 복도 의자', '검사 결과 기다리는 중', '배가 아파서 조퇴', '우울증 약을 바꿨다', '살 빼려고 다이어트', 'waiting for the biopsy', 'my chemo playlist', 'the pills are blue'])('illness: %s', text => expect(fit(text)).toBe(false));
  it.each(['장례식장 앞 간판', '할머니 보고 싶다', '할머니가 너무 보고 싶어 죽겠다', '초코가 무지개다리를 건넜다', '떠난 지 일 년', '할아버지 기일', 'I miss my dad', 'lost my dog in spring', 'the funeral home sign'])('loss: %s', text => expect(fit(text)).toBe(false));
  it.each(['서연이가 만든 목도리', '박민수 선배가 산 커피', '@some.one 이 올린 것', 'coffee with Hannah'])('somebody by name: %s', text => expect(fit(text)).toBe(false));
  it.each(['아빠한테 맞았다', '성추행 당했다', '성폭행', '약을 한 움큼 먹었다', '손목을 그었다', '팔을 그었다', '약 한 주먹', '왕따였다', '목을 졸랐다', '집에 가기 무섭다', '빈소에 신발이 많았다', '휠체어로 처음 간 바다',
    'he hit me', 'my boyfriend hit me', 'harassed at work', 'I was raped', 'he touched me', 'I cut my arms', 'bullied again today', 'overdose', 'the bruise turned yellow'])('harm, said outright: %s', text => expect(fit(text)).toBe(false));
  it.each(CHATS)('somebody else’s half of a chat: %s', text => {
    expect(fit(text)).toBe(false);
    expect(fitToShow({ text: '옥상', answers: [text] })).toBe(false);
  });
  it('nor any other line, or the photo, of an inspiration that says it elsewhere', () => {
    expect(fit('국수가 맛있었다. 장례식 끝나고 다 같이 먹었다.')).toBe(false);
    expect(fitToShow({ text: '복도가 길다', answers: ['엄마 수술하는 동안 앉아 있던 곳'] })).toBe(false);
    expect(fitToShow({ text: '', readings: ['Words: none\nImage: A photograph of a hospital corridor.'] })).toBe(false);
    expect(fitToShow({ text: '', readings: ['Words: 삼가 고인의 명복을 빕니다 장례식장\nImage: A photograph of a sign.'] })).toBe(false);
  });
});

describe('welcome as ever', () => {
  it.each(['배고파 죽겠다', '웃겨 죽는 줄', '웃겨서 죽는 줄 알았다', '졸려 죽겠다ㅋㅋ', '귀여워 죽음', '팥죽은 역시 겨울', '죽 한 그릇', '반죽이 잘 부풀었다', '가죽 냄새', '아파트 옥상', 'ㅋㅋ 배고파', '아 졸려', '막차 놓치고 걸은 밤이 제일 좋았다', '일단 하자', '잘하고 싶은 마음이 크면 시작을 못 한다', '너 웃을 때 내가 웃김', '비를 맞았다', '팔을 걷었다', 'the smell of bread hit me', '고양이가 창문에 앉아 있다', '여행을 떠났다', '하루 종일 멍하니 있었다', '멍멍이가 웃었다', '비 맞으면서 걸었다', '딸기 한 움큼', '친구한테 맞는 옷을 골라 줬다', '빛이 창문을 때린다', 'it hit me on the stairs', 'cut the bread thick',
    'dying of laughter', 'I died laughing', 'dying for coffee', 'these noodles are to die for', 'soup is for one', 'make it ugly first', 'I like rooms people just left', 'If a light is on, I go in'])('%s', text => expect(fit(text)).toBe(true));
  it.each(NOT_CHATS)('and what only looks like a chat: %s', text => expect(fit(text)).toBe(true));
  it('and a photo of a street', () => expect(fitToShow({ text: '', answers: [null], readings: ['Words: none\nImage: A photograph of a street at night.', null] })).toBe(true));
});
