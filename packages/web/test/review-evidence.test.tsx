// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): nothing. Real components render
 * synthetic owned API rows; persistence and ownership have SQL coverage. */
import {renderToStaticMarkup} from 'react-dom/server';
import {expect,it} from 'vitest';
import {ReviewEvidence} from '../src/components/ReviewEvidence';
import {LinePage} from '../src/components/LinePage';
import {principleAnswers,principleSaves} from '../src/components/PrincipleEvidence';
const row={answerId:'answer-1',sessionId:'session-1',preview:'I do not agree. (I also see a reason to reconsider.)',createdAt:'2026-10-03T00:00:00Z'};
/* THE LINK ASSERTION BECAME ITS OPPOSITE (2026-10-10), deliberately. Each
   quote used to carry `Read your thought ↗`, addressed at
   `/review/:session?thought=:answer`. That route is deleted with the review
   flow, so the link would have rendered, read correctly and gone nowhere —
   `docs/six-laws.md` Law 8, which is the one failure shape this codebase has
   met most often. Asserting its ABSENCE is what now protects the invariant
   the old assertion protected: every control on this block leads somewhere.
   Everything else here is unchanged, because the words themselves are
   unchanged — the quote, its label, the de-duplication across signals, and
   the escaping all still have to hold. */
it('labels human review words, preserves negation and quotes one saved thought once',()=>{
  const html=renderToStaticMarkup(<ReviewEvidence rows={[row,row]} locale="en-US"/>);
  expect(html).toContain(row.preview);expect(html).toContain('From your answers');expect(html.match(/<blockquote/g)).toHaveLength(1);
  expect(html).not.toContain('/review/');expect(html).not.toContain('<a ');
});
it('shows review-only principle support without pretending it was an inspiration',()=>{
  /* 2026-12-28: an opened principle is the page every line opens (`LinePage`). */
  const held={statement:'A principle.',citedSignals:[{id:'signal-1',statement:'A pattern',examples:[],reviewExamples:[row]},{id:'signal-2',statement:'Another pattern',reviewExamples:[row]}]} as never;
  expect(principleSaves(held),'an answer was counted as an inspiration').toEqual([]);
  const html=renderToStaticMarkup(<LinePage locale="en-US" onOpen={()=>undefined} onBack={()=>undefined}
    content={{id:'p',line:'A principle.',first:true,saves:principleSaves(held),after:<ReviewEvidence rows={principleAnswers(held)} locale="en-US"/>}}/>);
  expect(html).not.toContain('Your inspirations');expect(html).not.toContain('data-ground-save');
  expect(html.match(/From your answers/g)).toHaveLength(1);expect(html).not.toContain('An inspiration you saved');expect(html).toContain(row.preview);
  /* 2026-12-27: the pattern's own sentence is the system's working note and is never printed under a principle. */
  expect(html).not.toContain('A pattern');expect(html).not.toContain('Another pattern');
});
it('escapes authored text and marks long excerpts without exposing raw ids as prose',()=>{
  const html=renderToStaticMarkup(<ReviewEvidence rows={[{...row,preview:'<script>alert(1)</script> '+ 'Words '.repeat(60)}]} locale="en-US"/>);
  expect(html).not.toContain('<script>');expect(html).toContain('&lt;script&gt;');expect(html).toContain('…');expect(html).not.toContain('>answer-1<');
});
