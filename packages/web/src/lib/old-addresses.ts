/**
 * AN OLD ADDRESS ARRIVES AT TODAY'S SCREEN (audit ADDR-02, 2026-12-27).
 *
 * Three addresses still drew screens the product has since replaced: a
 * bookmark or a shared link to `/?inspiration=<id>` opened a fourth design
 * of a save, `/?view=field` a home with no creature and no sentence, and
 * `/?find=1` a third search surface. Each now has one place: the saves
 * sheet (`/?open=saves`), and a save opened on it (`&note=<id>`), where
 * finding is a field on the sheet.
 *
 * ONLY ON ARRIVAL. This runs once, before the router mounts, on the address
 * the browser was opened at. Home still writes some of these parameters for
 * its own states while it is open; those are not arrivals and are not
 * touched, so nothing the person is doing moves under them.
 *
 * LEFT ALONE, ON PURPOSE: an address with `reflection=` or `member=` (they
 * mean a state the saves sheet does not have), anything under `/w/`, an
 * address that already says `open=`, and `/days` (set aside by ruling; it
 * still answers, `lib/page-menu.ts`).
 *
 * `/?view=sky` IS THE PRINCIPLES PAGE (2026-12-28). It drew a second list of
 * the same sentences; they open on their own page now, so the old address
 * goes there.
 */
const ID = /^[A-Za-z0-9_-]{1,120}$/;

/** Today's address for an old one, or null when it is not one of these. */
export function todaysAddress(pathname: string, search: string, hash = ""): string | null {
  if (pathname !== "/") return null;
  const params = new URLSearchParams(search);
  if (params.has("open") || params.has("reflection") || params.has("member")) return null;
  const save = params.get("inspiration");
  if (save === null && params.get("view") === "sky" && params.get("find") !== "1") {
    params.delete("view");
    const rest = params.toString();
    return `/?open=principles${rest ? `&${rest}` : ""}${hash}`;
  }
  const field = params.get("view") === "field";
  const find = params.get("find") === "1";
  if (save !== null && !ID.test(save)) return null;
  if (save === null && !field && !find) return null;
  const next = new URLSearchParams();
  next.set("open", "saves");
  if (save) next.set("note", save);
  for (const [name, value] of params) if (name !== "inspiration" && name !== "view" && name !== "find" && name !== "note") next.append(name, value);
  return `/?${next.toString()}${hash}`;
}

/** Rewrites the address the app was opened at, in place: Back does not pass through the old one. */
export function arriveAtTodaysAddress(): void {
  if (typeof window === "undefined") return;
  const next = todaysAddress(window.location.pathname, window.location.search, window.location.hash);
  if (next) window.history.replaceState(window.history.state, "", next);
}
