import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, createInspiration, fetchInspiration, fetchInspirationSaveRequest,
  type ApiInspiration, type ApiInspirationProcessingReceipt, type ApiReflection, type CreateInspirationRequest } from './api';
import { useAgainByItself } from './again-by-itself';
import { hashStr } from './num';
import { talkOwed } from './talk-owed';
import { profileStorageKey, type ProfileStorageScope } from './profile-storage';

/**
 * ONE OPERATION, WHERE THERE WERE TWO (2026-10-10).
 *
 * This was a union: an inspiration, or a REFLECTION — a written answer to a
 * generated question, journalled with an `afterId` so the next question knew
 * which answer it followed, and a `continueReflecting` flag so saving could
 * ask for another one. Its only caller was `components/ReflectionFlow.tsx`,
 * which the founder folded: *"Typing happens in one place only: when you
 * correct."*
 *
 * `reflect: boolean` went too, and it is worth saying why separately: it told
 * this hook to open a question sheet after the save landed, and
 * `InspirationComposer` has only ever passed `false`. A field that nothing
 * could set, read by a branch nothing could reach.
 *
 * REFLECTIONS STILL EXIST, and are still written — a photo moment's "why"
 * rides the capture itself as `input.reflections`, which is one POST and
 * needs no journal of its own. What is gone is the second, separately
 * journalled act.
 */
export type AuthoredSaveInput = { operation: 'inspiration'; input: CreateInspirationRequest; draft?: { id: string; revision: number } };
type SavedReference = { inspirationId: string; reflectionId: string | null; processing?: ApiInspirationProcessingReceipt };
export type AuthoredSaveIntent = AuthoredSaveInput & { version: 1; accountId: string; profileId: string; requestId: string; createdAt: number; checksum: number; acknowledged?: SavedReference; rejected?: boolean; };
export interface AuthoredSaveResult { inspiration: ApiInspiration; reflection: ApiReflection | null; processing?: ApiInspirationProcessingReceipt; recovered: boolean }
type Phase = 'idle' | 'checking' | 'saving' | 'uncertain' | 'storage_error' | 'unsupported' | 'invalid' | 'removed' | 'rejected';

// A corruption checksum, NOT an authorization signature. The server owns
// authorization and input-hash conflict checks; UUIDs are never reused here.
function checksum(value: AuthoredSaveInput): number {
  return hashStr(JSON.stringify({ operation: value.operation, input: value.input, ...(value.draft ? { draft: value.draft } : {}) }));
}
function readIntents(prefix: string, scope: ProfileStorageScope, operation: AuthoredSaveInput['operation']) {
  const intents: AuthoredSaveIntent[] = [];
  const invalidKeys: string[] = [];
  for (let index = 0; index < localStorage.length; index += 1) {
    const key = localStorage.key(index);
    if (!key?.startsWith(prefix)) continue;
    try {
      const value = JSON.parse(localStorage.getItem(key)!) as AuthoredSaveIntent;
      if (value.version !== 1 || value.accountId !== scope.accountId || value.profileId !== scope.profileId || value.operation !== operation ||
        typeof value.requestId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.requestId) ||
        key !== prefix + value.requestId || !Number.isFinite(value.createdAt) || !value.input ||
        typeof value.input.text !== 'string' ||
        value.checksum !== checksum(value)) throw new Error('Unverifiable pending save');
      if ((value.rejected !== undefined && typeof value.rejected !== 'boolean') ||
        (value.acknowledged && (typeof value.acknowledged.inspirationId !== 'string' || !value.acknowledged.inspirationId || value.rejected))) throw new Error('Invalid saved reference');
      if (value.draft && (typeof value.draft.id !== 'string' || !Number.isSafeInteger(value.draft.revision) || value.draft.revision < 1)) throw new Error('Invalid draft reference');
      intents.push(value);
    } catch { invalidKeys.push(key); }
  }
  return { intents: intents.sort((a, b) => a.createdAt - b.createdAt || a.requestId.localeCompare(b.requestId)), invalid: invalidKeys.length > 0, invalidKeys };
}
function persist(prefix: string, intent: AuthoredSaveIntent) {
  const raw = JSON.stringify(intent), key = prefix + intent.requestId;
  localStorage.setItem(key, raw);
  if (localStorage.getItem(key) !== raw) throw new Error('Pending save was not retained');
}
/** A phone that keeps nothing has nothing to let go of. */
function forget(key: string) { try { localStorage.removeItem(key); } catch { /* storage refused */ } }

/* REQUEST IDS THIS TAB CREATED. sessionStorage is per tab and survives a
   reload of that tab only, so a resend is limited to this tab's own saves.
   Read once at first mount into memory; written on start(). */
const OWN_SAVES = 'waka:authoredSave:own';
function readOwn(): Set<string> {
  try { const ids = JSON.parse(sessionStorage.getItem(OWN_SAVES) ?? '[]'); return new Set(Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : []); }
  catch { return new Set(); }
}
function writeOwn(ids: Set<string>) {
  try { sessionStorage.setItem(OWN_SAVES, JSON.stringify([...ids].slice(-20))); } catch { /* resend after reload is a convenience */ }
}

/** One visible pending intent, with separate durable keys for simultaneous
 * tabs. Focus and storage events only READ. First page load and `online`
 * re-POST a journal THIS TAB created (read from disk) under its original
 * identity, and an explicit retry POSTs the immutable intent, after verifying
 * the server supports it; the server dedupes on that identity. Another tab's
 * journal is only read. See docs/plans/save-recovery.md. */
export function useAuthoredSave(options: {
  scope: ProfileStorageScope | null; operation: AuthoredSaveInput['operation']; inspirationId?: string; enabled?: boolean;
  journal?:string;
  // Callbacks must settle matching device drafts before returning. IndexedDB
  // media cleanup may be asynchronous; keep the save journal until it finishes.
  // Throwing leaves the request available for safe reconciliation on return.
  onResolved: (intent: AuthoredSaveIntent, result: AuthoredSaveResult, initiated: boolean, assertCurrent: () => void) => void | (() => void) | Promise<void | (() => void)>;
  onRemoved: (intent: AuthoredSaveIntent, assertCurrent: () => void) => void | Promise<void>;
  onEditRejected?: (intent: AuthoredSaveIntent) => void;
}) {
  const prefix = profileStorageKey(options.scope, `pendingSave:${options.operation}:${encodeURIComponent(options.journal ?? options.inspirationId ?? '')}:`);
  const live = useRef({ ...options, prefix }); live.current = { ...options, prefix };
  const [pending, setPending] = useState<AuthoredSaveIntent | null>(null);
  const intentRef = useRef<AuthoredSaveIntent | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [busy, setBusy] = useState(false);
  const working = useRef(false), mounted = useRef(false), epoch = useRef(0);
  const abort = useRef<AbortController | null>(null);
  const refresh = useRef<() => void>(() => {});
  /** A load/`online` resend that could not run yet (tab hidden, or a run in
      flight). The next scan that can run performs it: focus/visibility, or
      the end of the in-flight run. In memory only. */
  const resendOwed = useRef(false);
  const own = useRef<Set<string> | null>(null), firstMount = useRef(true);
  /** What the run in flight has done: a re-run must not re-POST over 'posted'. */
  const inFlight = useRef<'reading' | 'sending' | 'posted'>('reading');
  /** This page's server has answered in the language of save identities. */
  const honored = useRef(false), asking = useRef(false);
  /* THIS PHONE KEEPS NOTHING (2026-12-29): full, or storage refused. */
  const [held, setHeld] = useState(false);
  const isOwn = (intent: AuthoredSaveIntent | null | undefined) => Boolean(intent && own.current?.has(intent.requestId));

  const run = useCallback(async (intent: AuthoredSaveIntent, write: boolean, pressed = write, fresh = false) => {
    const owner = live.current, key = owner.prefix;
    if (!mounted.current || working.current || !key || !owner.scope || owner.enabled === false || (document.hidden && !write)) return;
    if (intent.rejected) { setPhase('rejected'); return; }
    working.current = true; inFlight.current = write ? 'sending' : 'reading'; setBusy(true); setPhase('checking');
    abort.current?.abort(); const controller = new AbortController(); abort.current = controller;
    const sequence = ++epoch.current;
    const owns = () => mounted.current && live.current.prefix === key && epoch.current === sequence;
    const current = () => { if (!owns() || controller.signal.aborted) throw new Error('Save observation superseded'); };
    const scoped = { profile: intent.profileId };
    let timeout = 0;
    let attempted = false;
    let rejectAborted!: () => void;
    const cancelled = new Promise<never>((_, reject) => { rejectAborted = () => reject(new Error('Save observation cancelled')); });
    controller.signal.addEventListener('abort', rejectAborted, { once: true });
    // The same deadline covers network observation and local settlement.
    // Callbacks fence late storage completions before changing live drafts.
    const deadline = new Promise<never>((_, reject) => {
      timeout = window.setTimeout(() => { controller.abort(); reject(new Error('Save check timed out')); }, 15_000);
    });
    const work = async (): Promise<AuthoredSaveResult> => {
      let saved = intent.acknowledged;
      let created: ApiInspiration | null = null;
      /* A request made in this same press was never sent, so there is nothing
         to find; looking also proves the server honors a save's identity, and
         once that is known (`prepare`) the words leave at the press instead
         of a trip there and back later. Every other send looks first. */
      if (!fresh || !honored.current) try {
        const found = await fetchInspirationSaveRequest(intent.requestId, scoped, controller.signal); current();
        if (found.operation !== intent.operation) throw new Error('Unexpected save identity');
        honored.current = true;
        /* Its answer was lost, and with it whether that server knew of the talk. */
        if (intent.input.fromMoment) talkOwed(intent.profileId, intent.requestId, intent.input);
        saved = { inspirationId: found.inspirationId, reflectionId: found.reflectionId, processing: found.processing };
      } catch (error) {
        current();
        if (!(error instanceof ApiError) || error.status !== 404) throw error;
        if (error.code !== 'save_not_found') throw new ApiError({ status: 404, code: 'save_protocol_unavailable', message: 'Save recovery is unavailable' });
        honored.current = true;
      }
      if (!saved) {
        if (!write) throw new Error('Save not yet observed');
        current(); setPhase('saving');
        attempted = true;
        const saveOptions = { ...scoped, requestId: intent.requestId, signal: controller.signal };
        inFlight.current = 'posted';
        created = await createInspiration(intent.input, saveOptions); current();
        if (!created?.id || created.profileId !== intent.profileId) throw new Error('Unexpected saved inspiration');
        saved = { inspirationId: created.id, reflectionId: null, processing: created.processing };
        const acknowledged = { ...intent, acknowledged: saved };
        // The original durable key is already safe to reconcile if quota fills
        // after the POST. Retain the acknowledgment in memory in that case.
        try { persist(key, acknowledged); } catch { /* original intent remains */ }
        intentRef.current = acknowledged; setPending(acknowledged);
      }
      current();
      const inspiration = created ?? await fetchInspiration(saved.inspirationId, scoped, controller.signal); current();
      if (inspiration.id !== saved.inspirationId || inspiration.profileId !== intent.profileId) throw new Error('Unexpected saved owner');
      /* The 410 that a MISSING ANSWER used to raise here is gone with the
         reflection operation. The server still raises its own 410 from
         `GET /inspirations/save-requests/:id` when the thing a journalled
         save points at has been deleted, and `onRemoved` still answers it —
         that is the path this client can still walk. */
      return { inspiration, reflection: null, processing: saved.processing, recovered: !created || created.saveRequest?.replayed === true };
    };
    try {
      const result = await Promise.race([work(), cancelled, deadline]);
      current();
      const afterSettlement = await Promise.race([Promise.resolve(live.current.onResolved(intent, result, pressed, current)), cancelled, deadline]);
      current();
      // Cleanup follows matching-draft settlement; a crash before cleanup can
      // only cause a read/replay, never a newly identified copy of these words.
      forget(key + intent.requestId);
      if (owns()) { intentRef.current = null; setPending(null); setPhase('idle'); }
      if (owns() && typeof afterSettlement === 'function') afterSettlement();
    } catch (error) {
      if (!owns()) return;
      if (error instanceof ApiError && error.status === 410 && error.code === 'saved_item_removed') {
        try {
          await Promise.race([Promise.resolve(live.current.onRemoved(intent, current)), cancelled, deadline]);
          current();
          forget(key + intent.requestId);
          intentRef.current = null; setPending(null); setPhase('removed');
        } catch { setPhase('storage_error'); }
      } else if (attempted && error instanceof ApiError && error.status === 400 && !intentRef.current?.acknowledged) {
        /* The server's sentence is for a program, in English: never said (2026-12-29). */
        const rejected = { ...intent, rejected: true };
        try { persist(key, rejected); } catch { /* the original immutable intent is still retained */ }
        intentRef.current = rejected; setPending(rejected); setPhase('rejected');
      } else setPhase(error instanceof ApiError && error.code === 'save_protocol_unavailable' ? 'unsupported' : 'uncertain');
    } finally {
      window.clearTimeout(timeout); controller.signal.removeEventListener('abort', rejectAborted); controller.abort();
      if (owns()) { working.current = false; setBusy(false); if (!intentRef.current || (resendOwed.current && isOwn(intentRef.current))) refresh.current(); }
      else if (mounted.current && !working.current) setBusy(false);
    }
  }, []);

  // `owe`: page load and `online` owe a re-POST under the same id; never a press.
  const scan = useCallback((owe = false) => {
    const at = live.current;
    if (owe) resendOwed.current = true;
    if (!mounted.current || working.current || !at.prefix || !at.scope || at.enabled === false || document.hidden) return;
    // The owed resend is consumed only here, by this tab, for its own journal.
    const owed = (intent: AuthoredSaveIntent) => { const send = resendOwed.current && isOwn(intent); if (send) resendOwed.current = false; return send; };
    if (intentRef.current) { void run(intentRef.current, owed(intentRef.current), false); return; }
    try {
      const found = readIntents(at.prefix, at.scope, at.operation);
      const next = found.intents.find(isOwn) ?? found.intents[0];
      if (next) { intentRef.current = next; setPending(next); void run(next, owed(next), false); }
      else { resendOwed.current = false; if (found.invalid) setPhase('invalid'); }
    } catch { resendOwed.current = false; /* storage refused: nothing can be waiting in it, so home says nothing */ }
  }, [run]);
  refresh.current = scan;

  useEffect(() => {
    // Only the true first mount owes the load resend; a re-run (enabled or
    // prefix change) only reads. A re-run after a run that was in flight
    // drops any owed resend (cleanup below), so it never re-POSTs over it.
    if (!own.current) own.current = readOwn();
    const first = firstMount.current; firstMount.current = false;
    mounted.current = true; epoch.current += 1; abort.current?.abort(); working.current = false;
    intentRef.current = null; setPending(null); setBusy(false); setPhase('idle'); scan(first);
    const onFocus = () => scan();
    const onOnline = () => scan(true);
    const onStorage = (event: StorageEvent) => { if (!event.key || event.key.startsWith(prefix ?? '\0')) scan(); };
    window.addEventListener('focus', onFocus); document.addEventListener('visibilitychange', onFocus); window.addEventListener('storage', onStorage);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('online', onOnline);
      if (working.current && inFlight.current === 'posted') resendOwed.current = false;
      else if (working.current && inFlight.current === 'sending') resendOwed.current = true; // not POSTed yet: still owed
      mounted.current = false; epoch.current += 1; abort.current?.abort(); working.current = false;
      window.removeEventListener('focus', onFocus); document.removeEventListener('visibilitychange', onFocus); window.removeEventListener('storage', onStorage);
    };
  }, [prefix, options.enabled, scan]);

  const start = useCallback((input: AuthoredSaveInput): boolean => {
    const at = live.current;
    if (!mounted.current || working.current || intentRef.current || at.enabled === false) return false;
    if (!at.scope || !at.prefix) { setPhase('unsupported'); return false; }
    try {
      let found: ReturnType<typeof readIntents> = { intents: [], invalid: false, invalidKeys: [] };
      try { found = readIntents(at.prefix, at.scope, at.operation); } catch { /* storage refused: nothing is waiting in it */ }
      if (found.invalid || found.intents.length) { scan(); return false; }
      if (input.operation !== at.operation) throw new Error('Unexpected save target');
      const copy = JSON.parse(JSON.stringify(input)) as AuthoredSaveInput;
      const intent: AuthoredSaveIntent = { ...copy, ...at.scope, version: 1, requestId: crypto.randomUUID(), createdAt: Date.now(), checksum: checksum(copy) };
      /* Written down before it is sent, so a closed tab can find it. Where the
         phone will not write it down it is sent all the same, from this page,
         under one id for every try: refusing meant a full phone could save
         nothing at all, with the server right there. */
      try { persist(at.prefix, intent); setHeld(false); } catch { setHeld(true); }
      resendOwed.current = false; own.current?.add(intent.requestId); writeOwn(own.current ?? new Set([intent.requestId]));
      intentRef.current = intent; setPending(intent); void run(intent, true, true, true);
      return true;
    } catch { setPhase('storage_error'); return false; }
  }, [run, scan]);

  /* Kept on this page only, so this page goes on sending it. */
  const waitsHere = held && phase === 'uncertain' && !busy && Boolean(pending) && !pending?.rejected;
  useAgainByItself(waitsHere, () => { const intent = intentRef.current; return intent ? run(intent, true, false) : undefined; });

  /** While the words are still being written: ask once, about an identity
      nobody has used, whether this server honors them. A failure is silence;
      the save then looks first, as it always did. */
  const prepare = useCallback(() => {
    const at = live.current;
    if (honored.current || asking.current || !at.scope || at.enabled === false) return;
    asking.current = true;
    const profile = at.scope.profileId;
    void (async () => {
      try { await fetchInspirationSaveRequest(crypto.randomUUID(), { profile }); }
      catch (error) { if (error instanceof ApiError && error.status === 404 && error.code === 'save_not_found') honored.current = true; }
      finally { asking.current = false; }
    })();
  }, []);

  const editRejected = () => {
    const intent = intentRef.current, at = live.current;
    if (!intent?.rejected || working.current || !at.prefix) return;
    try {
      at.onEditRejected?.(intent);
      forget(at.prefix + intent.requestId);
      intentRef.current = null; setPending(null); setPhase('idle');
    } catch { setPhase('storage_error'); }
  };
  /** This save goes on in the outbox under the same request id (`week-outbox`,
      which already holds it): the answer is no longer waited for here, and the
      note is free. Never a new id, so an answer that was on its way still counts. */
  const release = useCallback((requestId: string): boolean => {
    const at = live.current;
    if (!at.prefix || intentRef.current?.requestId !== requestId) return false;
    forget(at.prefix + requestId);
    epoch.current += 1; abort.current?.abort(); working.current = false; resendOwed.current = false;
    intentRef.current = null; setPending(null); setBusy(false); setPhase('idle');
    scan(); /* another left behind by a closed tab, if there is one */
    return true;
  }, [scan]);
  const resetInvalid = () => {
    const at = live.current;
    if (working.current || intentRef.current || !at.scope || !at.prefix) return;
    try {
      const found = readIntents(at.prefix, at.scope, at.operation);
      for (const key of found.invalidKeys) {
        // Explicit user reset only. Preserve uninterpreted bytes for recovery,
        // outside the pending namespace; never adopt or submit them as a draft.
        const backup = profileStorageKey(at.scope, `unrecoveredSave:${crypto.randomUUID()}`)!;
        localStorage.setItem(backup, JSON.stringify({ key, raw: localStorage.getItem(key) }));
        localStorage.removeItem(key);
      }
      setPhase('idle'); scan();
    } catch { setPhase('storage_error'); }
  };

  return { pending, phase, busy, waitsHere, start, prepare, retry: () => intentRef.current ? run(intentRef.current, true) : Promise.resolve(scan()),
    check: scan, release, editRejected, resetInvalid, dismiss: () => { if (!intentRef.current) setPhase('idle'); } };
}
