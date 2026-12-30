import { useEffect, useRef, type MutableRefObject } from 'react';

/** When they last pressed anything on this page; it begins with the page. */
export function useLastPress(): MutableRefObject<number> {
  const at = useRef(0);
  if (!at.current) at.current = Date.now();
  useEffect(() => {
    const press = () => { at.current = Date.now(); };
    document.addEventListener('click', press, true); document.addEventListener('keydown', press, true);
    return () => { document.removeEventListener('click', press, true); document.removeEventListener('keydown', press, true); };
  }, []);
  return at;
}
