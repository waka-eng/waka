/**
 * BACK IS ANSWERED BY THE CARD AGAIN, from the moment it is handed over until its owner
 * presses the "<" they can see.
 *
 * WHAT A PAGE CAN DO: Back cannot be stopped, only answered. The address it leads to is
 * covered by `CardGate`, and the card's own entry is put back on top of it. Many Backs in one
 * breath, or a browser that passes over entries nobody touched, leave WAKA altogether:
 * nothing of theirs is there, and coming back to this tab is coming back to the card.
 */
import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router-dom";

import { WAKA_CARD_PATH } from "./waka-card";

/** @param onTried Back was pressed, and this is still the card. */
export function useStaysOnCard(stays: boolean, onTried?: () => void): void {
  const navigate = useNavigate(), location = useLocation(), stood = useRef(false), tried = useRef(onTried);
  tried.current = onTried;
  const stands = location.pathname === WAKA_CARD_PATH && (location.state as { held?: boolean } | null)?.held === true;
  useEffect(() => {
    if (!stays) { stood.current = false; return; }
    if (stands) { stood.current = true; return; }
    if (stood.current) { stood.current = false; tried.current?.(); }
    navigate(WAKA_CARD_PATH, { state: { held: true }, replace: location.pathname !== WAKA_CARD_PATH });
  }, [stays, stands, location.key, location.pathname, navigate]);
}
