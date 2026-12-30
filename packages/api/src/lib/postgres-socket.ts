import net from 'node:net';

/**
 * WHAT IS ASKED TOGETHER HAS TO LEAVE TOGETHER (2026-12-30).
 *
 * The driver leaves the machine's own habit on: a second small message waits
 * until the first has been answered. `together` (`together.ts`) hands its first
 * questions over a moment apart, so the later ones stood in line for a whole
 * trip, on every page. The driver has no setting for it; it does take a socket.
 *
 * The socket is given back while it is still connecting, as the driver's own
 * is: what it writes waits for the connection, and a refusal or a close reaches
 * the driver's own handlers, which let go of the socket and ask for another.
 * `host` is what the certificate is checked against. A socket that is a file on
 * this machine is left to the driver.
 */
interface Asking { host: string | string[]; port: number | string | Array<number | string> }
const first = <T>(value: T | T[]): T | undefined => Array.isArray(value) ? value[0] : value;

function promptSocket({ host, port }: Asking): net.Socket {
  const at = first(host) || 'localhost', socket = new net.Socket();
  socket.setNoDelay(true);
  socket.connect(Number(first(port) ?? 5432), at);
  return Object.assign(socket, { host: at });
}

/** For one host on the network; anything else keeps the driver's own way of connecting. */
export function promptly(connection: string): { socket?: typeof promptSocket } {
  let host: string;
  try { host = decodeURIComponent(new URL(connection).hostname); } catch { return {}; }
  return host && !/[/,]/.test(host) ? { socket: promptSocket } : {};
}
