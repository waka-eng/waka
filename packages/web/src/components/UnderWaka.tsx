/**
 * ═══ THE BUBBLE IS ONLY WHAT IS SAID; WHAT YOU DO ABOUT IT STANDS UNDER WAKA (founder,
 * 2026-12-30: "Maybe the speech bubble should just be the speech bubble, and then the
 * reactions and actions towards the speech bubble should be separate") ═══
 *
 * One rule for every bubble of WAKA's (docs/six-laws.md): a label and the words inside it,
 * and everything that can be pressed about them in one place, on the night. A bubble goes on
 * writing its acts where it writes its words; this carries them to the page's place under
 * WAKA. Where a page has no such place they stand where they were written.
 *
 * REPLACES the row under the bubble's hairline (2026-10-15).
 */
import { createContext, useContext, useState, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

const Place = createContext<HTMLElement | null | undefined>(undefined);
/** The page's place under WAKA; null until it is drawn. */
export const UnderWaka = Place.Provider;

/** That place on a page that is not home: in its flow, after WAKA. `[place, wrap]`: the box, and what puts the bubble's acts in it. */
export function useUnderWaka(): [JSX.Element, (page: ReactNode) => JSX.Element] {
  const [at, setAt] = useState<HTMLElement | null>(null);
  return [<div key="under" ref={setAt} className="waka-under-flow" />, page => <UnderWaka value={at}>{page}</UnderWaka>];
}

function Under({ children }: { children: ReactNode }): JSX.Element | null {
  const place = useContext(Place);
  return place === undefined ? <>{children}</> : place ? createPortal(children, place) as unknown as JSX.Element : null;
}

/** What can be answered in words: each an outline on the night. */
export const BubbleActs = ({ className = '', ...rest }: ComponentPropsWithoutRef<'span'>): JSX.Element =>
  <Under><span className={`jar-char-bubble-acts ${className}`.trim()} {...rest} /></Under>;
