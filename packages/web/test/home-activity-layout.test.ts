/** WHAT THIS MOCKS, AND WHY (gate G6): nothing. These tests exercise the pure
 * space budget; actual DOM measurements and scrolling require browser checks. */
import {describe,expect,it} from 'vitest';
import {homeActivityLayout} from '../src/lib/home-activity-layout';

describe('home activity space budget',()=>{
  it('keeps decoration when the content and full-size companion fit',()=>{
    expect(homeActivityLayout(844,453,48,120).compact).toBe(false);
  });
  it('prioritizes activities and capture on a short phone without shrinking the character',()=>{
    const layout=homeActivityLayout(568,444,48,120);
    expect(layout.compact).toBe(true);
    expect(layout.contentLimit+20).toBe(layout.composerTop);
    expect(layout.composerTop+52+20+48).toBe(568);
  });
  it('handles long readings on desktop too, and does not depend on scroll position',()=>{
    const layout=homeActivityLayout(800,1100,48,120);
    expect(layout.compact).toBe(true);
    expect(layout.contentLimit).toBe(660);
    expect(homeActivityLayout(800,1100,48,120)).toEqual(layout);
  });
});

/* FOUNDER'S iPHONE, 2026-12-14: a long top of mind sent the creature off
   screen and stretched the bubble to the bar. The band that voted for compact
   had yielded (height 0, unseen): its hidden reading was measured anyway. */
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
describe('a yielded band asks for no room',()=>{
  it('keeps the creature on a 673px phone when nothing visible needs the space',()=>{
    expect(homeActivityLayout(673,0,48,120).compact).toBe(false);
  });
  it('measures a yielded band as empty, not by what it hides',()=>{
    const sim=readFileSync(join('src','canvas','simulation.ts'),'utf8');
    expect(sim,'the hidden band\'s content decides compact again').toMatch(/const naturalActivityHeight=yieldedBand\?0:/);
    expect(sim).toContain("const yieldedBand=hqEl?.classList.contains('jar-hq-inner--yielded');");
  });
});
