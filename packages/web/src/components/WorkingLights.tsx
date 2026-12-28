/**
 * WORK UNDER WAY IN A BAR IS THE APP'S THREE LIGHTS (the second look,
 * 2026-12-28). The bar of a note has room for about 45px between its tools
 * and Save on a phone, so "업로드 중…" was cut to "업로드…" there. The lights
 * are the wait every page already shows (`.chat-thinking-dots`); the words
 * stay for a screen reader. A failure is still said in words.
 */
export function WorkingLights({ words }: { words: string }): JSX.Element {
  return <><span className="chat-thinking-dots" aria-hidden="true"><i /><i /><i /></span><span className="sr-only">{words}</span></>;
}
