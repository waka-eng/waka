/**
 * THE CODE AN OAUTH ROUND TRIP CAME BACK WITH (`?error=`), read once and taken
 * off the URL so a reload does not show a stale line. One copy, used by the
 * sign-in beat, the remember beat and the app's browser handoff door.
 */
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

export function useReturnedError(): string | null {
  return useReturnedErrorEvent().code;
}
/** The same, with a count that moves on every arrival, so a surface can tell
    a new error (even the same code again) from the one it already cleared. */
export function useReturnedErrorEvent(): { code: string | null; seq: number } {
  const location = useLocation();
  const navigate = useNavigate();
  const [event, setEvent] = useState(() => ({ code: new URLSearchParams(location.search).get("error"), seq: 0 }));
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const error = params.get("error");
    if (!error) return;
    setEvent((before) => ({ code: error, seq: before.seq + 1 }));
    params.delete("error");
    const search = params.toString();
    navigate({ pathname: location.pathname, search: search ? `?${search}` : "", hash: location.hash }, { replace: true, state: location.state });
  }, [location.pathname, location.search, location.hash, location.state, navigate]);
  return event;
}

