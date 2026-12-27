/**
 * A LINK IS ITS TITLE AND WHERE IT IS (audit NOTE-06, 2026-12-27).
 *
 * With a title of its own: the title, then the site. With none (a pasted
 * address; some sites give the address back as the title): the host is the
 * title and the path, without its query string, is the line under it. The
 * whole address with its query was never something to read.
 */
export function linkWords(link: { title?: string | null; label?: string | null; siteName?: string | null; original: string | null; fallback: string }): { title: string; where: string } {
  let host = '', path = '';
  if (link.original) {
    try {
      const url = new URL(link.original);
      host = url.hostname.replace(/^www\./, '');
      try { path = decodeURIComponent(url.pathname); } catch { path = url.pathname; }
      path = path.replace(/\/$/, '');
    } catch { /* not an address: it has no host to show */ }
  }
  const named = [link.title, link.label].map(value => value?.trim()).find(value => value && value !== link.original && !/^https?:/i.test(value));
  if (named) return { title: named, where: link.siteName || host };
  return { title: host || link.fallback, where: host ? path : '' };
}
