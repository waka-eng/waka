/* Apart from the frame it stands in (`Skeleton`): the first screen folds nothing. */
import { useEffect, useRef, useState, type ReactNode } from "react";

import { caretAtADesk } from "../../lib/desk-focus";

/** Email and password (and, signing in, a passkey): folded until asked for. */
/* Once unfolded the fields stay mounted while folded (hidden), so folding
   never throws away what was typed. The word that unfolds them is one of the
   quiet line's two (`QuietLine`), and becomes the word that folds them. */
export function Unfolding({ open, children }: { open: boolean; children: ReactNode }): JSX.Element | null {
  const [ever, setEver] = useState(open);
  useEffect(() => { if (open) setEver(true); }, [open]);
  /* At a desk the caret is in the first field; a phone's keyboard stays down. */
  const fields = useRef<HTMLDivElement>(null), began = useRef(open);
  useEffect(() => { if (open && !began.current) caretAtADesk(fields.current); began.current = open; }, [open, ever]);
  return open || ever ? <div ref={fields} className="onb-unfold" hidden={!open}>{children}</div> : null;
}
