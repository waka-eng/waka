/**
 * SOMEBODY USING WAKA, WITHOUT A BROWSER.
 *
 * The server's tests write their own requests, and the web app's tests write
 * their own answers. So when the two stop agreeing (an address moves, a field
 * is renamed, a check on one side gets stricter) both suites stay green and
 * the person meets it. This joins them: what a test calls is the web app's own
 * request function, and what answers is the whole real server.
 *
 * WHAT THIS REPLACES, so a suite that uses it can say so (gate G6):
 *  - `fetch`, and only as a wire. A request to `/api` is handed to the real app
 *    in this process, with one person's own cookies, as their browser would. A
 *    picture on its way to storage goes to the repo's local storage stub. The
 *    embedding endpoint is answered from the words themselves. Anything else
 *    fails the test: no journey may reach the internet.
 *  - The model, by the repo's fake one (`tools/eval/fake-model.ts`). What it
 *    says still passes through every real check. What a live model would write
 *    is not shown by anything here.
 *
 * Accounts, sessions, routes, the queue, its jobs and Postgres are the real
 * ones. Everybody and everything written here is invented.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID } from "node:crypto";
import { vi } from "vitest";

import { concreteWord, createFakeModelProvider, hashEmbedding } from "../../../../tools/eval/fake-model.js";
import { startS3Stub, type StubHandle } from "../../../../tools/e2e/s3-stub.js";
import { signup, type ApiViewer } from "../../../web/src/lib/api/auth.js";
import { app } from "../../src/index.js";
import { getDb } from "../../src/lib/db.js";
import { EMBEDDING_2_SPACE } from "../../src/lib/embedding-2-space.js";
import { setDefaultModelProviderForTests, type ModelProvider } from "../../src/lib/model-provider.js";
import { runBackgroundJobWorker } from "../../src/lib/queue.js";
import { createTestDatabase, type TestDatabase } from "./db.js";

/** Where the page is served from: the only place the server takes a sign-up from. */
const HERE = "https://waka.test";
export const PASSWORD = "invented-password-1";
export const ADMIN = "operator@example.test";

/** One browser: its cookies, and what it was refused. */
export class Browser {
  private cookies = new Map<string, string>();
  /** Another browser holding the same cookies: what somebody has who copied them. */
  copy(): Browser { const other = new Browser(); other.cookies = new Map(this.cookies); return other; }
  /** Run something as this browser. Requests it makes carry these cookies and no one else's. */
  at<T>(act: () => T): T { return sitting.run(this, act); }
  async send(path: string, init: RequestInit): Promise<Response> {
    const headers = new Headers(init.headers);
    headers.set("Origin", HERE);
    if (this.cookies.size) headers.set("Cookie", [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; "));
    const response = await app.request(`${HERE}${path}`, { ...init, headers });
    for (const cookie of response.headers.getSetCookie()) {
      const [pair, ...rest] = cookie.split(";");
      const at = pair!.indexOf("="), name = pair!.slice(0, at).trim(), value = pair!.slice(at + 1);
      if (!value || rest.some((part) => /^\s*max-age=0\s*$/i.test(part))) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    return response;
  }
}
const sitting = new AsyncLocalStorage<Browser>();

export interface Person { email: string; name: string; profileId: string; me: ApiViewer; browser: Browser; at: Browser["at"] }

export interface RunningApp {
  t: TestDatabase;
  /** Everything the queue has to do, done, until nothing more is due. Returns what ran. */
  settle(): Promise<string[]>;
  /** Somebody new, signed up through the web app's own sign-up. */
  arrives(name: string, options?: { email?: string; locale?: "en-US" | "ko-KR" }): Promise<Person>;
  /** The operator whose address is on the list and proven. */
  operator(): Promise<Person>;
  /** What the model was asked, by the name of the call. */
  asked: string[];
  end(): Promise<void>;
}

/** The reply names a word of the person's own, and quotes the save it came from. */
const answerFromTheirOwn: NonNullable<ModelProvider["answerConversation"]> = async (input) => {
  const words = input.history.at(-1)!.content.toLowerCase();
  const at = input.sources.findIndex((source) => { const word = concreteWord(source.text); return word !== null && words.includes(word.toLowerCase()); });
  const source = input.sources[at];
  return { kind: "reply", followUpQuestion: null,
    answer: source ? `You wrote about the ${concreteWord(source.text)} before.` : "Tell me a little more about it.",
    citations: source ? [{ sourceNumber: at + 1, quote: source.text.slice(0, 60) }] : [] };
};

export async function openTheApp(): Promise<RunningApp> {
  const connection = process.env.DB_CONNECTION_URL!;
  const t = await createTestDatabase();
  const own = new URL(connection);
  own.searchParams.set("options", `-c search_path=${t.schemaName}`);
  process.env.DB_CONNECTION_URL = own.toString();
  const storage: StubHandle = await startS3Stub(0);
  for (const [name, value] of Object.entries({
    PUBLIC_WEB_URL: HERE, WAKA_STAGE: "development", SST_RESOURCE_App: '{"name":"waka","stage":"development"}',
    WAKA_SIGNUP_ADMISSION: "off", WAKA_BACKGROUND_JOB_AUTODRAIN: "0", WAKA_CONVERSATION_REPLIES: "1", WAKA_COHORTS: "1", WAKA_ADMIN_HUB: "1",
    WAKA_ENROLL_NEW_EMPTY_HUMAN_EMBEDDING_2: "1", OPENROUTER_API_KEY: "synthetic-no-network",
    WAKA_ADMIN_EMAILS: ADMIN, ATTACHMENTS_BUCKET: "journeys", ATTACHMENTS_ENDPOINT: storage.url,
  })) vi.stubEnv(name, value);

  const asked: string[] = [];
  setDefaultModelProviderForTests(new Proxy({ ...createFakeModelProvider(), answerConversation: answerFromTheirOwn } as ModelProvider, {
    get(target, key, receiver) {
      const value = Reflect.get(target, key, receiver) as unknown;
      if (typeof value !== "function") return value;
      return (...input: unknown[]) => { asked.push(String(key)); return (value as (...given: unknown[]) => unknown).apply(target, input); };
    },
  }));

  /* The jobs say how long they took, many times over. What went wrong is still printed. */
  const quiet = (["log", "info"] as const).map((level) => vi.spyOn(console, level).mockImplementation(() => {}));

  const wire = globalThis.fetch;
  vi.stubGlobal("fetch", async (to: Parameters<typeof fetch>[0], init: RequestInit = {}) => {
    const url = String(to);
    if (url.startsWith("/api/")) {
      const browser = sitting.getStore();
      if (!browser) throw new Error(`${init.method ?? "GET"} ${url} was sent by nobody: call it inside person.at(...)`);
      return browser.send(url, init);
    }
    if (url.startsWith(storage.url)) return wire(url, init);
    if (url === "https://openrouter.ai/api/v1/embeddings") {
      const { input } = JSON.parse(String(init.body)) as { input: string };
      return Response.json({ model: EMBEDDING_2_SPACE.wireModel, data: [{ index: 0, embedding: hashEmbedding(input) }] });
    }
    throw new Error(`A journey reaches no network, and this asked for ${url}`);
  });

  const settle = async () => {
    const ran: string[] = [];
    let ahead = 1000;
    for (let pass = 0; pass < 40; pass += 1) {
      const result = await runBackgroundJobWorker({ limit: 25, now: new Date(Date.now() + ahead), onClaimed: async (job) => { ran.push(job.type); } });
      if (result.failed) throw new Error(`${result.failed} background job(s) failed, after ${ran.join(", ")}`);
      if (result.claimed) continue;
      const [next] = await t.sql`SELECT min(run_after) AS at FROM background_jobs WHERE status = 'pending'`;
      const wait = next?.at ? new Date(next.at as string).getTime() - Date.now() : Infinity;
      /* What waits for another day (tomorrow's refresh) stays waiting. */
      if (wait > 20 * 60_000) return ran;
      ahead = Math.max(ahead, wait + 2000);
    }
    throw new Error(`The queue never went quiet: ${ran.join(", ")}`);
  };
  const arrives: RunningApp["arrives"] = async (name, options = {}) => {
    const browser = new Browser(), email = options.email ?? `${randomUUID()}@example.test`;
    const me = await browser.at(() => signup({ email, password: PASSWORD, name, preferredLocale: options.locale ?? "en-US", agreedToTerms: true, attestedAdult: true }));
    return { email, name, profileId: me.profile.id, me, browser, at: browser.at.bind(browser) };
  };
  return { t, asked, settle, arrives,
    operator: async () => {
      const person = await arrives("Operator", { email: ADMIN });
      /* A password sign-up has not shown it owns the address; the operator has. */
      await t.sql`UPDATE accounts SET email_verified_at = now() WHERE email = ${ADMIN}`;
      return person;
    },
    end: async () => {
      setDefaultModelProviderForTests(null);
      for (const one of quiet) one.mockRestore();
      vi.unstubAllGlobals(); vi.unstubAllEnvs();
      await storage.close(); await getDb().$client.end(); await t.cleanup();
      process.env.DB_CONNECTION_URL = connection;
    } };
}
