/**
 * THE CODE AN OAUTH ROUND TRIP CAME BACK WITH (`?error=`), read once and taken
 * off the URL so a reload does not show a stale line. One copy, used by the
 * sign-in beat, the remember beat and the app's browser handoff door.
 */
import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

export function useReturnedError(): string | null {
  const location = useLocation();
  const navigate = useNavigate();
  const [code, setCode] = useState(() => new URLSearchParams(location.search).get("error"));
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const error = params.get("error");
    if (!error) return;
    setCode(error);
    params.delete("error");
    const search = params.toString();
    navigate({ pathname: location.pathname, search: search ? `?${search}` : "", hash: location.hash }, { replace: true, state: location.state });
  }, [location.pathname, location.search, location.hash, location.state, navigate]);
  return code;
}

