import { act } from "react";

/** An opened note is looked at first (2026-12-30): its tools come with a press into its words, or,
    where it has none, with the ⋯'s "Add a word". This is that press. */
export async function write(): Promise<void> {
  const words = () => document.querySelector<HTMLTextAreaElement>(".waka-note-page");
  if (words()) { await act(async () => { words()!.focus(); }); return; }
  await act(async () => document.querySelector<HTMLButtonElement>(".waka-note-bar--looking .jar-note-actions-trigger")!.click());
  await act(async () => document.querySelector<HTMLElement>('[role="menuitem"]')!.click());
}
