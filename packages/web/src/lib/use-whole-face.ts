/** True once every file of the letters has been asked for, or none has to be. Words somebody wrote are
    not on the page before that: the first of them would ask for its own (`wholeFace`). */
import { useLayoutEffect, useState } from "react";

import { wholeFace } from "./face";

export function useWholeFace(needed: boolean): boolean {
  const [asked, setAsked] = useState(false);
  useLayoutEffect(() => {
    if (!needed) return undefined;
    let here = true;
    void wholeFace().then(() => { if (here) setAsked(true); });
    return () => { here = false; };
  }, [needed]);
  return !needed || asked;
}
