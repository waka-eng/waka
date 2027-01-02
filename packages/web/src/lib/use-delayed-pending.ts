/**
 * Delays showing a loading indicator until work has stayed pending longer than
 * `delayMs` (default 200ms) so fast responses never flash abrupt spinners or
 * skeleton frames.
 */
import { useEffect, useState } from "react";

export function useDelayedPending(pending: boolean, delayMs = 200): boolean {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!pending) {
      setVisible(false);
      return;
    }
    const timer = window.setTimeout(() => setVisible(true), delayMs);
    return () => window.clearTimeout(timer);
  }, [pending, delayMs]);

  return pending && visible;
}
