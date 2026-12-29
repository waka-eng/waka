/**
 * THE ONE THING THIS WORKER DOES: when Android's share sheet sends WAKA a
 * picture, it arrives as a form POST, which a page cannot read. This reads
 * it, puts the picture down on this device, and sends the browser on to the
 * page that asks about it. It saves nothing and sends nothing anywhere.
 *
 * WHAT IT CANNOT DO, AND WHY: it is registered with the scope `/share/in`
 * (`src/lib/share-worker.ts`), an address no page of WAKA lives at. A browser
 * only asks a worker about addresses inside its scope, so home, the app's
 * files and every `/api` call never pass through here. It holds no cache.
 *
 * TO TURN IT OFF: change `ON` to false and deploy. A device that has the
 * worker fetches this file again when WAKA is next opened (and on the next
 * share); the new one empties what waits for nobody and removes itself. NEVER DELETE THIS
 * FILE and never revert past it: a worker whose file is missing stays as it was.
 * With no worker, a share is answered by `infra/share-in.mjs`.
 *
 * ANY WEBSITE CAN POST A FORM TO THIS ADDRESS, exactly as any website can open
 * `/share?text=…`. So nothing is kept without a press on the page; what is
 * taken is bounded in number and size, only a few arrivals wait at a time, and
 * the page checks the bytes before it shows a picture. What home has taken up
 * for somebody (`held`) is theirs, and this never clears it.
 *
 * The names and limits here are `src/lib/shared-pictures.ts`'s; a test holds
 * the two together, because this file is served as it is and imports nothing.
 */
const ON = true;
const ADDRESS = '/share/in';
const DATABASE = 'waka-shared-pictures';
const STORE = 'waiting';
const MOST_PICTURES = 6;
const LARGEST_PICTURE = 25 * 1024 * 1024;
/** Two shares, one straight after the other, both stand (2026-12-29); a page that keeps posting does not fill the phone. */
const MOST_WAITING = 3;
const LONGEST_WAIT = 10 * 60 * 1000;

self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (event) => { if (!ON) event.waitUntil(leave()); });
if (ON) self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'POST' || request.mode !== 'navigate' || url.origin !== self.location.origin || url.pathname !== ADDRESS) return;
  event.respondWith(receive(request).catch(() => goTo({ missed: '1' })));
});

async function receive(request) {
  const form = await request.formData();
  const words = (name, most) => { const value = form.get(name); return typeof value === 'string' ? value.slice(0, most) : ''; };
  const said = { title: words('title', 2000), text: words('text', 20000), url: words('url', 4000) };
  /* A form with no picture chosen still sends one file with no name and no bytes. */
  const sent = form.getAll('pictures').filter((item) => typeof item !== 'string' && (item.size || item.name));
  const small = sent.filter((item) => item.size <= LARGEST_PICTURE);
  const pictures = small.slice(0, MOST_PICTURES);
  if (pictures.length < sent.length) said.left = small.length < sent.length ? 'large' : 'many';
  if (!pictures.length) return goTo(said.title || said.text || said.url || said.left ? said : { missed: '1' });
  const id = crypto.randomUUID();
  try { await put({ id, at: Date.now(), pictures }); }
  catch (error) { return goTo({ ...said, left: '', missed: error && error.name === 'QuotaExceededError' ? 'full' : '1' }); }
  return goTo({ ...said, in: id });
}

/** After `#`, which stays in the browser: shared words never reach a server's log. */
function goTo(said) {
  const words = new URLSearchParams();
  for (const [name, value] of Object.entries(said)) if (value) words.set(name, value);
  return Response.redirect(`/share#${words}`, 303);
}

function put(arrival) {
  return withStore((store) => {
    const all = store.getAll();
    all.onsuccess = () => {
      const nobodys = all.result.filter((row) => !row.held).sort((a, b) => b.at - a.at);
      const stay = arrival ? nobodys.filter((row, at) => at < MOST_WAITING - 1 && Date.now() - row.at <= LONGEST_WAIT) : [];
      for (const row of nobodys) if (!stay.includes(row)) store.delete(row.id);
      if (arrival) store.put(arrival);
    };
  });
}
function withStore(work) {
  return new Promise((resolve, reject) => {
    const opening = indexedDB.open(DATABASE, 1);
    opening.onupgradeneeded = () => { opening.result.createObjectStore(STORE, { keyPath: 'id' }); };
    opening.onerror = () => reject(opening.error);
    opening.onsuccess = () => {
      const db = opening.result;
      const change = db.transaction(STORE, 'readwrite');
      change.oncomplete = () => { db.close(); resolve(); };
      change.onabort = () => { db.close(); reject(change.error); };
      work(change.objectStore(STORE));
    };
  });
}
async function leave() {
  await put(null).catch(() => undefined);
  await self.registration.unregister();
}
