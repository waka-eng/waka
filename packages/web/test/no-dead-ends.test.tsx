// @vitest-environment jsdom
/**
 * EVERY STATE A LIST CAN BE IN HAS A WAY ON.
 *
 * An audit at f2afcbe2 walked the chat list into its unlucky states and found
 * two that were sentences with nothing under them: the list that could not
 * load ("Couldn't load your conversation list." — and only leaving could
 * change it), and the empty list asking "What’s on your mind?"
 * over a page with nowhere to type. A state with no control in it is a dead
 * end however true its sentence is.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6).
 *
 *   `lib/api/conversations` — the one list read the overlay makes on mount,
 *   and the delete it can make from a row. It is the layer directly beneath
 *   this component: the overlay calls its read and renders what comes back,
 *   with no fixture fallback in between, so a wrong mock renders the wrong
 *   state and a red test rather than a green one describing something else.
 *
 * The real `DialogSurface`, the real catalogs and the real class contract run.
 */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ConversationsOverlay } from "../src/components/ConversationsOverlay";
import { deleteConversation, listConversations } from "../src/lib/api/conversations";

vi.mock("../src/lib/api/conversations", () => ({ listConversations: vi.fn(), deleteConversation: vi.fn() }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.resetAllMocks();
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
});

async function show(node: JSX.Element): Promise<void> {
  await act(async () => root.render(node));
  await act(async () => undefined);
}

const press = async (label: string): Promise<void> => {
  /* By its words, or by its name where it is a glyph (New chat and a row's
     ⋯ since 2026-12-27). */
  const button = [...host.querySelectorAll("button")].find((node) => node.textContent === label || node.getAttribute("aria-label") === label);
  if (!button) throw new Error(`no "${label}" on screen: ${host.textContent}`);
  await act(async () => button.click());
  await act(async () => undefined);
};

describe("the chat list", () => {
  it("offers Try again when the list could not load, and reads it again", async () => {
    vi.mocked(listConversations).mockRejectedValueOnce(new Error("down"))
      .mockResolvedValue({ conversations: [] } as never);
    await show(
      <ConversationsOverlay locale="en-US" profileId="profile-1" title="Chats"
        onClose={() => undefined} onOpen={() => undefined} />,
    );
    expect(host.textContent).toContain("Couldn’t load past chats.");
    await press("Try again");
    expect(listConversations).toHaveBeenCalledTimes(2);
    expect(host.textContent).not.toContain("Couldn’t load past chats.");
  });

  it("puts a door into a new chat beside the empty list", async () => {
    vi.mocked(listConversations).mockResolvedValue({ conversations: [] } as never);
    const open = vi.fn();
    await show(
      <ConversationsOverlay locale="en-US" profileId="profile-1" title="Chats"
        onClose={() => undefined} onOpen={open} />,
    );
    expect(host.textContent).toContain("No chats yet.");
    /* 2026-12-28: the line itself gives the step, not only the corner. */
    const step = host.querySelector<HTMLButtonElement>(".waka-over-empty > button")!;
    expect(step.textContent).toBe("New chat");
    await act(async () => { step.click(); });
    expect(open).toHaveBeenCalledWith(null);
  });
});


/* A CHAT'S DELETE DELETES (founder, 2026-11-26: "dont confirm and just
   delete"): no question is asked; a failure says so on the row and keeps it.
   WHERE IT IS (founder, 2026-12-27, with a mouse: "삭제 위치도 좀 이상하고"):
   in the row's own ⋯, not over the card that opens the chat, so it is the
   ⋯ and then Delete. That replaces "on a single press" for a pointer (it
   was a hover and a press); it is still one press on the word. */
it('offers a new chat from a populated list and deletes one from its ⋯ with no question', async () => {
  vi.mocked(listConversations).mockResolvedValue({ conversations: [{
    id: 'chat-1', profileId: 'profile-1', revision: 1,
    updatedAt: '2026-10-23T12:00:00Z', preview: 'A question worth keeping',
  }] } as never);
  const open = vi.fn();
  await show(<ConversationsOverlay locale="en-US" profileId="profile-1" title="Chats" onClose={() => undefined} onOpen={open} />);
  await press('New chat');
  expect(open).toHaveBeenCalledWith(null);
  vi.mocked(deleteConversation).mockRejectedValueOnce(new Error('offline'));
  expect([...host.querySelectorAll('button')].some((node) => node.textContent === 'Delete'), 'Delete stands on the row before its ⋯ is pressed').toBe(false);
  await press('More');
  await press('Delete');
  expect(host.textContent, 'a question came back before deleting').not.toContain('Delete this chat?');
  expect(deleteConversation).toHaveBeenCalledWith('profile-1', 'chat-1');
  expect(host.querySelector('[role="alert"]')?.textContent).toContain("It’s still here");
  expect(host.textContent).toContain('A question worth keeping');
  vi.mocked(deleteConversation).mockResolvedValueOnce(undefined);
  await press('More');
  await press('Delete');
  expect(host.textContent).not.toContain('A question worth keeping');
  /* One new chat on a page (2026-12-28): the emptied list's own word is it,
     and the round door that said the same beside it is put away. */
  expect([...host.querySelectorAll('button')].filter((node) => (node.getAttribute('aria-label') ?? node.textContent) === 'New chat').map((node) => node.className)).toEqual(['']);
});
