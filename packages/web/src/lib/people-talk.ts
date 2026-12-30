/**
 * ONE TALK, KEPT AS IT IS (goal `people-you-share-it-with`, slice 3).
 *
 * Read when it opens, every few seconds while it is on the screen, and after every
 * press. A read is a page of the newest words; earlier ones are asked for and stay.
 *
 * NOTHING HERE SAYS THAT SOMEBODY LOOKED, or is writing. What is marked read is for
 * this person's own list and nobody else is ever told.
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { ApiError } from "./api/http";
import { fetchPeopleChat, readPeopleChat, sendPeopleMessage, type ApiPeopleChat, type ApiPeopleChatNow } from "./api/people";

const READ_MS = 4_000;

export interface PeopleTalkNow {
  chat: ApiPeopleChat | null;
  /** Not reached yet; it asks again by itself. `gone`: there is no such talk for them. */
  state: "loading" | "unread" | "gone" | "here";
  busy: boolean;
  /** Where help is, for the writer alone. It stands at the end of the talk until something else of theirs is sent. */
  help: string | null;
  read(): void;
  older(): Promise<void>;
  /** One press. Refused or not, where help is comes with it. True once it went through; otherwise why, as the server's code. */
  act(work: () => Promise<ApiPeopleChatNow | { ok: true }>): Promise<true | string>;
  send(body: string): Promise<true | string>;
}
const whyNot = (error: unknown): string => (error instanceof ApiError && error.code) || "not_sent";

export function usePeopleTalk(id: string): PeopleTalkNow {
  const [chat, setChat] = useState<ApiPeopleChat | null>(null), [state, setState] = useState<PeopleTalkNow["state"]>("loading");
  const [busy, setBusy] = useState(false), [help, setHelp] = useState<string | null>(null);
  /* A read that began before a press does not undo what the press answered. */
  const turn = useRef(0), alive = useRef(true), told = useRef<string | null>(null), working = useRef(false), late = useRef(false);
  const press = useRef<{ body: string; id: string } | null>(null);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const land = useCallback((next: ApiPeopleChat) => {
    setState("here");
    setChat((was) => {
      const first = next.messages[0], from = first ? was?.messages.findIndex((one) => one.id === first.id) ?? -1 : -1;
      /* What was read further up stays, and keeps its own answer to "is there more". */
      const kept = was && from > 0 && !next.over ? was.messages.slice(0, from).filter((one) => !next.back.includes(one.id)) : [];
      return { ...next, messages: [...kept, ...next.messages], older: kept.length ? was!.older : next.older };
    });
    const newest = next.messages.at(-1)?.id ?? null, mark = `${newest}:${next.unread}`;
    if (!next.over && (next.unread || told.current === null) && told.current !== mark) { told.current = mark; void readPeopleChat(id, newest).catch(() => { told.current = null; }); }
  }, [id]);
  const read = useCallback(() => {
    if (working.current) return;
    const mine = turn.current;
    void fetchPeopleChat(id).then(({ chat: next }) => { if (alive.current && turn.current === mine) land(next); }, (error) => {
      if (alive.current && turn.current === mine) setState((was) => (error instanceof ApiError && [403, 404].includes(error.status) ? "gone" : was === "here" ? was : "unread"));
    });
  }, [id, land]);
  useEffect(() => {
    read();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") read(); }, READ_MS);
    const back = () => { if (document.visibilityState === "visible") read(); };
    document.addEventListener("visibilitychange", back);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", back); };
  }, [read]);

  const doing = async (work: () => Promise<void>): Promise<true | string> => {
    if (working.current) return "busy";
    working.current = true; turn.current += 1; setBusy(true);
    try { await work(); return true; } catch (error) { if (alive.current && error instanceof ApiError && error.help) setHelp(error.help); if (alive.current && error instanceof ApiError && error.code === "over") late.current = true; return whyNot(error); }
    finally { working.current = false; if (alive.current) { setBusy(false); if (late.current) { late.current = false; read(); } } }
  };
  const act: PeopleTalkNow["act"] = (work) => doing(async () => {
    const done = await work();
    if (alive.current && "chat" in done) { land(done.chat); if (done.help) setHelp(done.help); }
  });
  const send: PeopleTalkNow["send"] = (body) => doing(async () => {
    /* The same words pressed again are the same press: one sent twice is there once. */
    if (press.current?.body !== body) press.current = { body, id: crypto.randomUUID() };
    const { message, help: near } = await sendPeopleMessage(id, press.current);
    press.current = null;
    if (!alive.current) return;
    setChat((was) => was && { ...was, messages: [...was.messages.filter((one) => one.id !== message.id), message] });
    setHelp(near ?? null);
  });
  const older = async () => {
    const first = chat?.messages[0];
    if (!first) return;
    const page = (await fetchPeopleChat(id, first.id)).chat;
    if (alive.current) setChat((was) => was && was.messages[0]?.id === first.id ? { ...was, messages: [...page.messages, ...was.messages], older: page.older } : was);
  };
  return { chat, state, busy, help, read, older, act, send };
}
