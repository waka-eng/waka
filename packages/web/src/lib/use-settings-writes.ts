/**
 * THE NAME AND THE LANGUAGE, WRITTEN FROM THE SETTINGS PANEL.
 *
 * Lifted out of `Home.tsx` so the ordering rules below can be tested on
 * their own; the page holds no copy of them.
 *
 * ONE QUEUE FOR BOTH WRITES. The name endpoint is a replace, not a patch —
 * `PATCH /auth/me/profile` requires `preferredLocale` beside the name — so a
 * name write carries a language too. Sent side by side, a name write that
 * left before a language change could land after it and put the old
 * language back; two name writes could land out of order and leave the
 * older name on the account. So every write waits for the one before it,
 * and a name write carries the last language the SERVER ACCEPTED at the
 * moment it is sent — not the one showing when they typed, and not one a
 * language write queued BEHIND it still only wants: that write may yet be
 * refused, and the rename would already have put it on the account.
 *
 * ONLY THE NEWEST WRITE OF EACH KIND SPEAKS. Busy, failed and the field are
 * decided by the latest name write and the latest language write; an older
 * one settling first neither clears "busy" early nor reports a failure the
 * newer write has already superseded.
 *
 * THE FIELD CONVERGES ON WHAT WAS LAST SENT, NOT ON THE ACCOUNT. Typing the
 * old name back while a rename is out used to be skipped as "no change" —
 * it matched `accountName`, which had not updated yet — and the rename then
 * landed, leaving the account on the name the person had just typed away.
 * The comparison is with the last name SENT, so typing back schedules a
 * write back. "Last sent" is dropped once that write lands — from then on
 * the name the SERVER CONFIRMED is the comparison and what the field shows,
 * because the account's name in the session may not have been re-applied
 * yet — and both are dropped when the account's name changes.
 *
 * A REFUSED LANGUAGE IS NOT CARRIED. Only a language write's success moves
 * the accepted language, and it does so INSIDE the queued task, before the
 * queue moves on — so a rename waiting behind it carries that language, and
 * a refused one is never carried.
 *
 * TWO FAILURE FLAGS. A language write succeeding must not hide a rename
 * that is still failed, and the other way round.
 *
 * WHAT THE NETWORK ATE GOES AGAIN BY ITSELF (2026-12-29). The field showed
 * the new name while the account kept the old one, and only typing it again
 * sent it. Each waits on the shared clock, the newest of its kind only; one
 * the server refuses waits for the person.
 *
 * A NAME IS ON THE DEVICE UNTIL THE ACCOUNT HAS IT (2026-12-31). Closed within the
 * settle time, or before the answer, the app forgot it. It is kept under the name it
 * replaces and goes when the app is next open; a name given elsewhere since wins.
 */
import { useCallback, useEffect, useRef, useState } from "react";

import { mayGoYet, useAgainByItself } from "./again-by-itself";
import type { SupportedLocale } from "./locales";
import type { ProfileStorageScope } from "./profile-storage";
import { keepTyped, lineKey, onlyTyped, readTyped, wordsDidNotGo } from "./typed-answers";

type Trouble = "waits" | "refused" | null;

export interface SettingsWritesInput {
  /** The profile this name and language are of. What waits is theirs alone:
      it is dropped here when another person is signed in on this page, and one
      already on its way says whose it is, so the server refuses it. */
  owner: string;
  /** Where what is typed is kept until it is the account's. */
  scope?: ProfileStorageScope | null;
  accountName: string;
  /** The language the account holds now. */
  locale: SupportedLocale;
  /** Writes the name; resolves with the name the server confirmed. */
  updateName: (name: string, preferredLocale: SupportedLocale, as: string) => Promise<string | undefined>;
  updateLocale: (preferredLocale: SupportedLocale, as: string) => Promise<unknown>;
  /** How long the field must be still before its name is written. */
  settleMs: number;
}

export function useSettingsWrites(input: SettingsWritesInput) {
  const [typed, setTyped] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState<string | null>(null);
  const [nameBusy, setNameBusy] = useState(false);
  const [localeBusy, setLocaleBusy] = useState(false);
  const [nameTrouble, setNameTrouble] = useState<Trouble>(null);
  const [localeTrouble, setLocaleTrouble] = useState<Trouble>(null);
  const owedName = useRef<string | null>(null), owedLocale = useRef<SupportedLocale | null>(null);

  const live = useRef(input);
  live.current = input;
  const chain = useRef<Promise<void>>(Promise.resolve());
  const nameToken = useRef(0), localeToken = useRef(0), localePending = useRef(0), namePending = useRef(0);
  const lastSent = useRef<string | null>(null);
  const confirmedRef = useRef<string | null>(null);
  const acceptedLocale = useRef(input.locale);
  /* With no language write out, the accepted language is the one the account
     holds — which another tab may have changed. */
  if (localePending.current === 0) acceptedLocale.current = input.locale;
  const timer = useRef<number | null>(null);
  useEffect(() => () => { if (timer.current !== null) window.clearTimeout(timer.current); }, []);
  /* The account's name moved (this write re-applied, or another tab): it is
     the truth again, and nothing remembered here outranks it. */
  useEffect(() => {
    /* NOT while a rename is still out: an OLDER rename landing re-applies the
       account's name while a newer one is queued, and forgetting the newer
       one here would make typing the older name back look like "no change" —
       and the queued rename would then land over it. */
    if (namePending.current > 0) return;
    lastSent.current = null;
    confirmedRef.current = null;
    setConfirmed(null);
  }, [input.accountName]);

  const owner = useRef(input.owner);
  useEffect(() => {
    if (owner.current === input.owner) return;
    owner.current = input.owner;
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null; nameToken.current += 1; localeToken.current += 1;
    owedName.current = null; owedLocale.current = null; lastSent.current = null; confirmedRef.current = null;
    typedNow.current = null; setTyped(null); setConfirmed(null); setNameTrouble(null); setLocaleTrouble(null); setNameBusy(false); setLocaleBusy(false);
  }, [input.owner]);

  /** Run after every write already queued; never rejects the queue itself. */
  const enqueue = useCallback(<T,>(write: () => Promise<T>): Promise<T> => {
    const run = chain.current.then(write);
    chain.current = run.then(() => undefined, () => undefined);
    return run;
  }, []);

  /* Over the name the account holds now. */
  const typedNow = useRef<string | null>(null);
  const holdName = (value: string | null) => {
    const { scope, accountName } = live.current;
    if (scope) keepTyped(scope, `name:${lineKey(accountName)}`, value?.trim() && value.trim() !== accountName ? { text: value } : null);
  };
  const scopeKey = input.scope ? `${input.scope.accountId}:${input.scope.profileId}` : null;
  useEffect(() => {
    const { scope, accountName, owner: as } = live.current;
    if (!scope || !as || scope.profileId !== as) return;
    const about = `name:${lineKey(accountName)}`;
    onlyTyped(scope, "name:", about);
    /* One the server refused goes nowhere by itself, so it is not put over a name given elsewhere since. */
    if (typedNow.current !== null) { if (timer.current !== null || namePending.current > 0 || owedName.current !== null) holdName(typedNow.current); return; }
    const left = readTyped(scope, about);
    if (!left?.text.trim()) return;
    typedNow.current = left.text; setTyped(left.text);
    if (left.unsent) setNameTrouble("refused"); else void sendName(left.text);
  }, [scopeKey, input.owner, input.accountName]); // eslint-disable-line react-hooks/exhaustive-deps

  const onName = useCallback((value: string) => {
    setTyped(value); setNameTrouble(null); owedName.current = null; typedNow.current = value;
    holdName(value);
    if (timer.current !== null) window.clearTimeout(timer.current);
    const trimmed = value.trim();
    /* AN EMPTY NAME IS NOT A RENAME. The field may be empty while somebody
       clears it to type a new one; writing that would blank the account
       between two keystrokes. */
    if (!trimmed || trimmed === (lastSent.current ?? confirmedRef.current ?? live.current.accountName)) return;
    timer.current = window.setTimeout(() => { timer.current = null; void sendName(value); }, live.current.settleMs);
  }, []);

  const sendName = useCallback((value: string): Promise<void> => {
      const trimmed = value.trim();
      const mine = ++nameToken.current, as = live.current.owner;
      lastSent.current = trimmed;
      namePending.current += 1;
      setNameBusy(true);
      return enqueue(() => live.current.updateName(trimmed, acceptedLocale.current, as))
        .then(
          (serverName) => {
            /* Only the NEWEST rename's landing settles what was sent; an older
               one landing while a newer is queued changes nothing here. */
            if (mine !== nameToken.current) return;
            const landed = serverName ?? trimmed;
            lastSent.current = null;
            owedName.current = null; setNameTrouble(null);
            confirmedRef.current = landed;
            setConfirmed(landed);
            /* Hand the field back ONLY if it still holds what was sent:
               whatever was typed while the write was out stays. */
            setTyped(current => (current === value ? null : current));
            if (typedNow.current === value) { holdName(null); typedNow.current = null; }
          },
          (reason: unknown) => {
            if (mine !== nameToken.current) return;
            lastSent.current = null;
            /* Typing again since then: the words on the way are the newer ones. */
            if (timer.current !== null) return;
            owedName.current = mayGoYet(reason) ? value : null;
            setNameTrouble(owedName.current === null ? "refused" : "waits");
            if (owedName.current === null) wordsDidNotGo(live.current.scope ?? null, `name:${lineKey(live.current.accountName)}`, value);
          },
        )
        .finally(() => {
          namePending.current -= 1;
          if (mine === nameToken.current) setNameBusy(false);
        });
  }, [enqueue]);
  useAgainByItself(nameTrouble === "waits", () => (owedName.current === null ? undefined : sendName(owedName.current)));

  const sendLocale = useCallback((next: SupportedLocale): Promise<void> => {
    const mine = ++localeToken.current, as = live.current.owner;
    localePending.current += 1;
    setLocaleBusy(true);
    return enqueue(() => live.current.updateLocale(next, as).then(
      /* inside the task, so it happens before the queue moves on */
      (result) => { acceptedLocale.current = next; return result; },
    ))
      .then(
        () => { if (mine === localeToken.current) { owedLocale.current = null; setLocaleTrouble(null); } },
        (reason: unknown) => {
          if (mine !== localeToken.current) return;
          owedLocale.current = mayGoYet(reason) ? next : null;
          setLocaleTrouble(owedLocale.current === null ? "refused" : "waits");
        },
      )
      .finally(() => {
        localePending.current -= 1;
        if (mine === localeToken.current) setLocaleBusy(false);
      });
  }, [enqueue]);
  const onLocale = useCallback((next: SupportedLocale) => { owedLocale.current = null; setLocaleTrouble(null); void sendLocale(next); }, [sendLocale]);
  useAgainByItself(localeTrouble === "waits", () => (owedLocale.current === null ? undefined : sendLocale(owedLocale.current)));

  return {
    name: typed ?? confirmed ?? input.accountName,
    nameBusy,
    localeBusy,
    failed: nameTrouble !== null || localeTrouble !== null,
    /** What to say: a refusal first, since only that one waits for them. */
    said: nameTrouble === "refused" ? "profileSaveError" as const : localeTrouble === "refused" ? "worldPressAgain" as const
      : nameTrouble || localeTrouble ? "worldSendsWhileOpen" as const : null,
    onName,
    onLocale,
  };
}
