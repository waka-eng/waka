/**
 * ═══ BEFORE IT ASKS FOR ONE OF YOURS, WAKA OFFERS ONE OF ITS OWN (2026-12-30) ═══
 *
 * "Do not show this to anybody." Everybody shows everybody. Two people in a
 * hall turn their phones round and each WAKA has done something else.
 *
 * Only these two lines and two acts come with home. What happens after a press
 * (`SecretStage`, `character/shapes`) is a file of its own, brought once home
 * stands; pressed before it is here, the bubble waits for it. The words are here and not
 * in the catalogue, which everybody loads.
 */
import { useEffect } from "react";

import type { SupportedLocale } from "../lib/locales";
import type { Shape } from "../character/gesture";
import { BreathWords } from "./BreathWords";
import { BubbleActs } from "./UnderWaka";
import { latePiece } from "./LatePiece";

const WORDS = {
  ko: { ask: "이건 아무한테도\n보여 주지 마세요.", see: "볼래요", later: "나중에" },
  en: { ask: "Do not show this\nto anybody.", see: "Let me see", later: "Later" },
};
export const secretIn = (locale: SupportedLocale): "ko" | "en" => (locale.startsWith("ko") ? "ko" : "en");

export interface SecretProps {
  locale: SupportedLocale;
  /** The body it is done with: the world's, or a page's. */
  shape: (kind: Shape | null) => void;
  /** Nobody but them can ever see what they write next. Said only where it is so. */
  alone: boolean;
  onWrite: () => void;
  onLater: () => void;
}
const bringStage = () => latePiece(() => import("./SecretStage").then(m => m.SecretStage), { name: "the secret", leave: p => p.onLater, place: "inside" });
/* named only where the build asks for it, so elsewhere there is no such file; nothing draws it there */
const SecretStage = import.meta.env.VITE_WAKA_SECRET === "1" ? bringStage() : (null as unknown as ReturnType<typeof bringStage>);

export function SecretAsk({ going, onSee, ...props }: SecretProps & { going: boolean; onSee: () => void }): JSX.Element {
  const say = WORDS[secretIn(props.locale)];
  useEffect(() => {
    const bring = () => { void SecretStage.bring().catch(() => undefined); };
    if (typeof window.requestIdleCallback === "function") {
      const idle = window.requestIdleCallback(bring, { timeout: 1500 });
      return () => window.cancelIdleCallback(idle);
    }
    const later = window.setTimeout(bring, 300);
    return () => window.clearTimeout(later);
  }, []);
  if (going) return <SecretStage {...props} />;
  return <>
    <span className="jar-char-bubble-reading"><BreathWords text={say.ask} /></span>
    <BubbleActs>
      <button type="button" className="jar-char-bubble-act" onClick={onSee}>{say.see}</button>
      <button type="button" className="jar-char-bubble-act jar-char-bubble-act--quiet" onClick={props.onLater}>{say.later}</button>
    </BubbleActs>
  </>;
}
