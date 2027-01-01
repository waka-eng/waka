import { useEffect, useState, type ComponentType } from 'react';
import { askDidNotCome, useAskWanted } from '../lib/ai-yes';

/** The question about AI (`AiAsk`), loaded when it is asked and not before. One that did not load is loaded again at the next press. */
export function AiAskWhenAsked() {
  const wanted = useAskWanted();
  const [Page, setPage] = useState<ComponentType | null>(null);
  useEffect(() => {
    if (wanted && !Page) void import('./AiAsk').then((page) => setPage(() => page.AiAsk), askDidNotCome);
  }, [wanted, Page]);
  return Page ? <Page /> : null;
}
