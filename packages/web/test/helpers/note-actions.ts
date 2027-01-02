/** WHAT THIS MOCKS, AND WHY (gate G6): nothing. Opens the rendered header menu. */
import { act } from 'react';
export async function openNoteActions(root: ParentNode = document): Promise<void> {
  if (!root.querySelector('.waka-note-bar--saved button[aria-label="Delete"], .waka-note-bar--saved button[aria-label="삭제"]')) throw new Error('Note actions are missing');
  if (root.querySelector('.waka-note-bar--saved .jar-note-actions-trigger')) throw new Error('The obsolete More menu returned');

}

/** An opened note is looked at first (2026-12-30): its tools come with a press into its words, or,
    where it has none, with the ⋯'s "Add a word". This is that press. */
export async function write(): Promise<void> {
  const words = () => document.querySelector<HTMLTextAreaElement>(".waka-note-page");
  if (words()) { await act(async () => { words()!.focus(); }); return; }
  await act(async () => document.querySelector<HTMLButtonElement>(".waka-note-bar--looking .waka-dock-tool")!.click());
}
