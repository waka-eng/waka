import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const sstConfig = readFileSync(resolve(__dirname, "../../../sst.config.ts"), "utf8");

it('pins Terra for Top of Mind synthesis/review and keeps signals on DeepSeek in the shared environment', () => {
  const shared = sstConfig.match(/const runtimeEnvironment = \{([\s\S]*?)\n    \};/)?.[1];
  expect(shared).toContain('OPENROUTER_GENERATION_MODEL: "deepseek/deepseek-v4.1-flash-1017"');
  expect(shared).toContain('WAKA_MODEL_SYNTHESIZE: "openai/gpt-6.1-terra"');
  expect(shared).toContain('WAKA_MODEL_TOP_OF_MIND_REVIEW: "openai/gpt-6.1-terra"');
});

it('raises CloudFront custom origin read timeout to 60s to match the 60s API Lambda timeout', () => {
  const router = sstConfig.match(/new sst\.aws\.Router\("Router", \{([\s\S]*?)\n        \}\)/)?.[1];
  expect(router).toContain('originReadTimeout: 60');
});

it('binds optional TiroApiKey to the API Lambda only, never to shared runtime env or workers', () => {
  expect(sstConfig).toContain('process.env.WAKA_TIRO === "on" ? new sst.Secret("TiroApiKey") : undefined');
  const sharedEnv = sstConfig.match(/const runtimeEnvironment = \{([\s\S]*?)\n    \};/)?.[1] ?? '';
  const sharedLinks = sstConfig.match(/const runtimeLinks = \[([\s\S]*?)\];/)?.[1] ?? '';
  const apiFn = sstConfig.match(/new sst\.aws\.Function\("Api", \{([\s\S]*?)\n    \}\);/)?.[1] ?? '';
  const workerFn = sstConfig.match(/new sst\.aws\.Function\("BackgroundWorker", \{([\s\S]*?)\n    \}\);/)?.[1] ?? '';
  const principleFn = sstConfig.match(/new sst\.aws\.Cron\("PrincipleRefresh", \{([\s\S]*?)\n    \}\);/)?.[1] ?? '';
  expect(apiFn).toContain('TIRO_API_KEY: tiroApiKey.value');
  expect(sharedEnv).not.toContain('TIRO_API_KEY');
  expect(sharedLinks).not.toContain('tiroApiKey');
  expect(workerFn).not.toContain('TIRO_API_KEY');
  expect(principleFn).not.toContain('TIRO_API_KEY');
});

it('binds optional APNs and FCM push secrets to the API Lambda only, never to shared runtime env or workers', () => {
  expect(sstConfig).toContain('process.env.WAKA_APNS === "on" ? new sst.Secret("ApnsKeyP8") : undefined');
  expect(sstConfig).toContain('process.env.WAKA_FCM === "on" ? new sst.Secret("FcmServiceAccountJson") : undefined');
  const sharedEnv = sstConfig.match(/const runtimeEnvironment = \{([\s\S]*?)\n    \};/)?.[1] ?? '';
  const sharedLinks = sstConfig.match(/const runtimeLinks = \[([\s\S]*?)\];/)?.[1] ?? '';
  const apiFn = sstConfig.match(/new sst\.aws\.Function\("Api", \{([\s\S]*?)\n    \}\);/)?.[1] ?? '';
  const workerFn = sstConfig.match(/new sst\.aws\.Function\("BackgroundWorker", \{([\s\S]*?)\n    \}\);/)?.[1] ?? '';
  const principleFn = sstConfig.match(/new sst\.aws\.Cron\("PrincipleRefresh", \{([\s\S]*?)\n    \}\);/)?.[1] ?? '';
  expect(apiFn).toContain('APNS_KEY_P8: apnsKeyP8.value');
  expect(apiFn).toContain('FCM_SERVICE_ACCOUNT_JSON: fcmServiceAccountJson.value');
  expect(sharedEnv).not.toContain('APNS_KEY_P8');
  expect(sharedEnv).not.toContain('FCM_SERVICE_ACCOUNT_JSON');
  expect(sharedLinks).not.toContain('apnsKeyP8');
  expect(sharedLinks).not.toContain('fcmServiceAccountJson');
  expect(workerFn).not.toContain('APNS_KEY_P8');
  expect(workerFn).not.toContain('FCM_SERVICE_ACCOUNT_JSON');
  expect(principleFn).not.toContain('APNS_KEY_P8');
  expect(principleFn).not.toContain('FCM_SERVICE_ACCOUNT_JSON');
});

describe("SST API admin route environment flags", () => {
  /*
    The two flags asserted here are the two the API actually reads
    (`isAdminBackgroundJobsEnabled`). Pinning the gate to the dev stages is the
    point: a flag that leaked into production would open the queue surface to
    anyone who reached it.
  */
  it("enables the admin route gates only for dev/development stages", () => {
    expect(sstConfig).toContain(
      'const isDevelopmentDomain = $app.stage === "development" || $app.stage === "dev";',
    );

    const devOnlyAdminFlags = sstConfig.match(
      /\.\.\.\(isDevelopmentDomain\s*\?\s*\{(?<body>[\s\S]*?)\}\s*:\s*\{\}\),/,
    );

    expect(devOnlyAdminFlags?.groups?.body).toEqual(
      expect.stringContaining('WAKA_ENABLE_ADMIN_ROUTES: "true"'),
    );
    expect(devOnlyAdminFlags?.groups?.body).toEqual(
      expect.stringContaining('WAKA_ENABLE_BACKGROUND_JOBS_ADMIN: "true"'),
    );
  });
});

describe("SST background job delivery", () => {
  it('scopes one-time job schedules, cancellation and their invocation role to this worker', () => {
    expect(sstConfig).toContain('WAKA_BACKGROUND_JOB_WAKE_GROUP: jobWakeGroup.name');
    expect(sstConfig).toContain('WAKA_BACKGROUND_JOB_WAKE_ROLE: jobWakeRole.arn');
    expect(sstConfig).toContain('Principal: { Service: "scheduler.amazonaws.com" }');
    expect(sstConfig).toContain('Condition: { ArnEquals: { "aws:SourceArn": arn } }');
    expect(sstConfig).toContain('actions: ["iam:PassRole"], resources: [jobWakeRole.arn]');
    expect(sstConfig).toContain('arn.replace(":schedule-group/", ":schedule/") + "/waka-job-*"');
    expect(sstConfig).toMatch(/new aws\.iam\.RolePolicy\("ReadingWakeInvoke",[\s\S]*?Resource: arn/);
    expect(sstConfig).toContain('policy: backgroundWorker.arn.apply(');
  });
  /*
    Work is pushed, not polled: enqueueing wakes the worker directly, so a
    capture begins deriving in the same second and an idle deployment issues
    no queries at all — which is what lets a serverless Postgres sleep.

    The three parts below are one mechanism, and any one of them missing
    silently degrades every capture to "whenever the daily sweep runs":
    the API must know which function to wake, be allowed to wake it, and
    actually do so on enqueue.
  */
  const apiFunction = sstConfig.match(
    /new sst\.aws\.Function\("Api", \{(?<body>[\s\S]*?)\n    \}\);/,
  );

  it('pins native asynchronous retry delivery to two extra invocations',()=>{
    const worker=sstConfig.match(/new sst\.aws\.Function\("BackgroundWorker", \{(?<body>[\s\S]*?)\n    \}\);/);
    expect(worker?.groups?.body).toMatch(/retries:\s*2\s*,/);
  });

  it("tells the API which worker to wake", () => {
    expect(apiFunction?.groups?.body).toEqual(
      expect.stringContaining("WAKA_BACKGROUND_WORKER_FUNCTION: backgroundWorker.name"),
    );
  });

  it("lets the API invoke that worker", () => {
    expect(apiFunction?.groups?.body).toEqual(
      expect.stringContaining('actions: ["lambda:InvokeFunction"]'),
    );
    expect(apiFunction?.groups?.body).toEqual(
      expect.stringContaining("resources: [backgroundWorker.arn]"),
    );
  });

  it("wakes the worker from the enqueue path", () => {
    const queueSource = readFileSync(
      resolve(__dirname, "../src/lib/queue.ts"),
      "utf8",
    );
    expect(queueSource).toMatch(/else await wakeBackgroundWorker\(\)/);
    // A worker that wakes itself would start a fresh invocation per job it
    // enqueues, chaining without end; its own drain loop covers that instead.
    expect(queueSource).toMatch(/isBackgroundWorkerProcess/);
  });

  /*
    The sweep is the safety net for what a push cannot reach — a backoff that
    outlived its invocation, a row locked by a worker that died, a wake-up
    call that never landed. It may be infrequent; it may not be absent.
  */
  it("keeps a safety-net sweep enabled", () => {
    const backgroundJobDrain = sstConfig.match(
      /new sst\.aws\.Cron\("BackgroundJobDrain", \{(?<body>[\s\S]*?)\n    \}\);/,
    );

    expect(backgroundJobDrain?.groups?.body).toEqual(
      expect.stringContaining("enabled: true"),
    );
    expect(backgroundJobDrain?.groups?.body).toMatch(/schedule: "rate\(1 day\)"/);
  });

  /*
    Nothing polls behind the worker, so one invocation has to carry a whole
    chain: a derivation enqueues a synthesis, and stopping after one batch
    would strand the half the person actually reads.
  */
  it("drains until the queue is dry, bounded", () => {
    const workerSource = readFileSync(
      resolve(__dirname, "../src/background-worker.ts"),
      "utf8",
    );
    expect(workerSource).toMatch(/while \(passes < MAX_DRAIN_PASSES\)/);
    // Both halves of the stop condition. "Claimed nothing" stopped meaning
    // "the queue is dry" when the per-account model budget landed: a pass
    // also claims nothing when it spends its whole deferral allowance
    // stepping over accounts at their cap, with somebody else's runnable job
    // waiting right behind them. The behaviour is pinned in
    // src/background-worker.test.ts; the shape is pinned here because this is
    // the test that reads the loop.
    expect(workerSource).toMatch(
      /if \([^\n]*\bresult\.claimed === 0 && result\.deferred === 0\)*\) break/,
    );
  });
});

describe("SST synthesis timeout", () => {
  it("gives a bounded synthesis pass room to finish inside one request", () => {
    const apiFunction = sstConfig.match(
      /new sst\.aws\.Function\("Api", \{(?<body>[\s\S]*?)\n    \}\);/,
    );

    expect(apiFunction?.groups?.body).toEqual(
      expect.stringContaining('timeout: "60 seconds"'),
    );
  });
});

describe("SST principle generation cadence", () => {
  /*
    The owner's decision, drift-locked: principles are generated once per day
    at midnight PST and NOTHING else may trigger generation. Any second call
    site for the enqueue silently reintroduces a cadence the layer's meaning
    forbids — which is exactly why this is a test and not a comment.
  */
  it("runs the nightly cron at midnight PST, enabled", () => {
    const principleRefresh = sstConfig.match(
      /new sst\.aws\.Cron\("PrincipleRefresh", \{(?<body>[\s\S]*?)\n    \}\);/,
    );
    expect(principleRefresh?.groups?.body).toMatch(/schedule: "cron\(0 8 \* \* \? \*\)"/);
    expect(principleRefresh?.groups?.body).toEqual(expect.stringContaining("enabled: true"));
    expect(principleRefresh?.groups?.body).toEqual(
      expect.stringContaining("packages/api/src/principle-refresh.handler"),
    );
  });

  it("keeps principle enqueueing behind the material eligibility service", () => {
    const srcRoot = resolve(__dirname, "../src");
    const offenders: string[] = [];
    const allowed = new Set([
      "lib/queue.ts", // the definition
      "lib/principle-status.ts", // material eligibility and deduplication
    ]);
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(path);
          continue;
        }
        if (!entry.name.endsWith(".ts") || entry.name.endsWith(".test.ts")) continue;
        const rel = relative(srcRoot, path);
        if (allowed.has(rel)) continue;
        let source:string;
        try{source=readFileSync(path,'utf8');}catch(error){
          // Vocabulary tests create/remove source probes concurrently. A file
          // that ceased to exist is not runtime code; other read errors fail.
          if((error as NodeJS.ErrnoException).code==='ENOENT')continue;throw error;
        }
        if (source.includes("enqueueRefreshPrinciples(")) {
          offenders.push(rel);
        }
      }
    };
    walk(srcRoot);
    expect(
      offenders,
      `Principle enqueue bypasses the material service: ${offenders.join(", ")}.`,
    ).toEqual([]);
  });
});

describe("the attachments bucket stays private, which is what makes its CORS rule free", () => {
  /*
    WHY THIS GATE EXISTS, AND WHY IT DOES NOT ASSERT THE ORIGIN LIST.

    The bucket's CORS block allows `*`, and three separate audits have flagged
    it. The reasoning for keeping it is written beside it in `sst.config.ts`
    and comes down to one fact: a CORS rule decides whether a BROWSER lets
    script read a response, never whether S3 serves one. Authorization here is
    SigV4 — a five-minute signature over one key under one profile's prefix,
    minted only after a session check — and `curl` honours no CORS rule, so
    narrowing the origin list would change nothing about who can read an
    object.

    That argument has exactly one precondition: the bucket is private. Public
    read would create the unauthenticated request that CORS would then be the
    last thing standing in front of, and `*` would stop being free in the same
    commit. So the precondition is what gets a gate, rather than the origin
    list that does not matter — and if someone makes this bucket public, this
    fails and sends them to the comment that tells them what else to change.
  */
  const attachments = sstConfig.match(
    /new sst\.aws\.Bucket\("Attachments", \{(?<body>[\s\S]*?)\n    \}\);/,
  );

  it("is declared at all, so a rename cannot make this gate vacuous", () => {
    expect(attachments?.groups?.body).toBeTypeOf("string");
    /* The thing the whole argument is about, held here so that a CORS block
       removed or rewritten elsewhere still meets this reasoning on the way. */
    expect(attachments?.groups?.body).toEqual(expect.stringContaining('allowOrigins: ["*"]'));
  });

  it("grants no public or CDN access, and installs no policy of its own", () => {
    const body = attachments?.groups?.body ?? "";
    /* `access` is SST's switch for public / CloudFront reads; `transform`
       is how a raw bucket policy would be attached underneath it. Either one
       can create a read this bucket's model does not expect. */
    expect(
      body,
      'The Attachments bucket declares access or a policy transform. If reads can now happen without a presigned URL, the `allowOrigins: ["*"]` CORS rule above it is no longer free — pin it to the known web origins in this same change, and read the comment beside it first.',
    ).not.toMatch(/\b(access|transform|policy)\s*:/);
  });

  it("is reached only through the link, so the signing identity stays the Lambda role", () => {
    /* No `allow:` statement anywhere hands `s3:GetObject` on this bucket to
       anything but the linked functions' roles. If one appeared, the "every
       byte is signature-gated" claim would need re-checking. */
    expect(sstConfig).toEqual(expect.stringContaining("attachmentsBucket,"));
    expect(sstConfig).not.toMatch(/Principal:\s*"\*"/);
  });
});

describe('owner-approved production Chat',()=>{
 it('shares the verified development model, enablement and key across API/worker while admin gates remain dev-only',()=>{
  const shared=sstConfig.match(/const runtimeEnvironment = \{([\s\S]*?)\n    \};/)?.[1];
  expect(shared).toContain('WAKA_MODEL_CHAT: "deepseek/deepseek-v4.1-flash-1017"');
  expect(shared).toContain('WAKA_CONVERSATION_REPLIES: (isDevelopmentDomain || $app.stage === "production") && process.env.WAKA_CONVERSATION_REPLIES !== "0" ? "1" : "0"');
  expect(shared).toContain('OPENROUTER_API_KEY: openRouterApiKey.value');
  const development=shared?.match(/\.\.\.\(isDevelopmentDomain[\s\S]*?\n        : \{\}\)/)?.[0];
  expect(development).toContain('WAKA_ENABLE_ADMIN_ROUTES: "true"');
  expect(development).toContain('WAKA_ENABLE_BACKGROUND_JOBS_ADMIN: "true"');
  expect(development).not.toContain('WAKA_MODEL_CHAT');
  expect(sstConfig).toMatch(/"BackgroundWorker", \{[\s\S]*?\.\.\.runtimeEnvironment/);
  expect(sstConfig).toMatch(/"Api", \{[\s\S]*?\.\.\.runtimeEnvironment/);
 });
});

describe('attachment event delivery authority',()=>{
 it('binds S3-only sends to the same bucket/account and creates notifications after the policy',()=>{
  expect(sstConfig).not.toContain('attachmentsBucket.subscribeQueue(');
  expect(sstConfig).toContain('new aws.sqs.QueuePolicy("AttachmentObjectEventsSendPolicy"');
  expect(sstConfig).toContain('identifiers: ["s3.amazonaws.com"]');
  expect(sstConfig).toContain('variable: "aws:SourceArn", values: [attachmentsBucket.arn]');
  expect(sstConfig).toContain('variable: "aws:SourceAccount", values: [aws.getCallerIdentityOutput().accountId]');
  expect(sstConfig).toContain('new aws.s3.BucketNotification("AttachmentObjectEventsNotification"');
  expect(sstConfig).toContain('{ dependsOn: [objectEventsSendPolicy] }');
 });
 it('gives the cleanup handler only object deletion, scoped queue polling and no bucket CRUD link',()=>{
  const subscriber=sstConfig.slice(sstConfig.indexOf('    const objectEventSubscriber = objectEvents.subscribe({')).split('}, { batch:')[0];
  expect(subscriber).toContain('link: [dbConnectionUrl]');
  expect(subscriber).not.toContain('link: [dbConnectionUrl, attachmentsBucket]');
  expect(subscriber).toContain('actions: ["s3:DeleteObject"]');
  expect(subscriber).toContain('resources: [attachmentsBucket.arn.apply(arn => `${arn}/*`)]');
  expect(subscriber).toContain('ATTACHMENTS_BUCKET: attachmentsBucket.name');
  expect(subscriber).not.toMatch(/s3:\*|s3:GetObject|s3:PutObject/);
  expect(subscriber).toContain('transform: { role: { assumeRolePolicy: JSON.stringify({');
  expect(subscriber).toContain('Principal: { Service: "lambda.amazonaws.com" }');
 });
});

it('configures fresh-empty-human enrollment on the API for supported deployed stages',()=>{
 const api=sstConfig.slice(sstConfig.indexOf('const api ='));
 expect(api).toContain('{ WAKA_ENROLL_NEW_EMPTY_HUMAN_EMBEDDING_2: "1" }');
 expect(sstConfig.match(/WAKA_ENROLL_NEW_EMPTY_HUMAN_EMBEDDING_2/g)).toHaveLength(1);
});


it('keeps challenge configuration conditional and API-only, production closed by default',()=>{
 const shared=sstConfig.slice(sstConfig.indexOf('const runtimeEnvironment'),sstConfig.indexOf('const jobWakeGroup'));
 const worker=sstConfig.slice(sstConfig.indexOf('const backgroundWorker ='),sstConfig.indexOf('const api ='));
 const api=sstConfig.slice(sstConfig.indexOf('const api ='),sstConfig.indexOf('const principleRefresh ='));
 expect(sstConfig).toContain('signupAdmissionMode === "turnstile" ? new sst.Secret("TurnstileSecret") : undefined');
 expect(api).toContain('WAKA_TURNSTILE_SECRET: turnstileSecret.value');expect(api).toContain('WAKA_SIGNUP_ADMISSION: signupAdmissionMode');
 expect(shared+worker).not.toContain('WAKA_TURNSTILE_SECRET');
 expect(sstConfig.match(/WAKA_TURNSTILE_SECRET:/g)).toHaveLength(1);
});

it("adds a host-only security policy to the public router and locks the API origin with edge verification and viewer-IP stamping", () => {
  const start = sstConfig.indexOf("    const responseHeaders = publicDomain");
  const end = sstConfig.indexOf("\n    // Route /api,", start);
  expect(start).toBeGreaterThan(0);
  expect(end).toBeGreaterThan(start);

  const evaluate = new Function(
    "publicDomain", "aws", "sst", "$util", "$app", "WAKA_CERT_ARN", "SHARE_IN_INJECTION",
    "mcpAuthChallengeCode", "apiViewerIpCode", "deriveEdgeOriginToken", "EDGE_ORIGIN_VERIFY_HEADER",
    "sessionSecret", "api", "attachmentsBucket", "AWS_REGION", "process",
    sstConfig.slice(start, end) + "\nreturn router;",
  );
  const resources: string[] = [];
  let responseHeadersArgs: any;
  const aws = {
    Provider: class {
      constructor(name: string, public args: any) { resources.push(name); }
    },
    wafv2: {
      WebAcl: class {
        arn = "arn:aws:wafv2:us-east-1:123:global/webacl/PublicEdgeWaf/abc";
        constructor(name: string, public args: any) { resources.push(name); }
      },
    },
    cloudfront: {
      ResponseHeadersPolicy: class {
        id = "header-policy";
        constructor(name: string, public args: any) { resources.push(name); responseHeadersArgs = args; }
      },
      Function: class {
        arn: string;
        constructor(name: string, public args: any) {
          resources.push(name);
          this.arn = `arn:aws:cloudfront::123:function/${name}`;
        }
      },
    },
  };
  const sst = { aws: { Router: class {
    constructor(name: string, public args: any) { resources.push(name); }
  } } };
  const util = { all: (values: unknown[]) => ({ apply: (read: (input: unknown[]) => unknown) => read(values) }) };
  const appMeta = { stage: "production" };
  const mcpStub = (domain: string) => `function handler(event){return "${domain}";}`;
  const apiIpStub = () => `function handler(event){return event.request;}`;
  const deriveStub = (secret: string, stage: string, domain: string) => `hmac:${secret}:${stage}:${domain}`;
  const fakeSecret = { value: { apply: (read: (secret: string) => string) => read("stage-secret") } };
  const fakeApi = { url: "https://abc123.lambda-url.us-west-2.on.aws/" };
  const fakeBucket = { name: { apply: (read: (name: string) => string) => read("waka-attachments-fixture") } };
  const envStub = { env: {} as Record<string, string | undefined> };
  expect(evaluate(undefined, aws, sst, util, appMeta, "cert", "share rule", mcpStub, apiIpStub, deriveStub, "x-waka-edge-verify", fakeSecret, fakeApi, fakeBucket, "us-west-2", envStub)).toBeUndefined();
  expect(resources).toEqual([]);

  const router = evaluate("waka.im", aws, sst, util, appMeta, "cert", "share rule", mcpStub, apiIpStub, deriveStub, "x-waka-edge-verify", fakeSecret, fakeApi, fakeBucket, "us-west-2", envStub);
  expect(router.args.edge.viewerRequest).toEqual({ injection: "share rule" });
  expect(router.args.edge.viewerResponse).toBeUndefined();
  expect(resources).toEqual(["PublicResponseHeaders", "McpAuthChallenge", "ApiViewerIp", "Router"]);
  const cdn: Record<string, any> = {
    defaultCacheBehavior: { targetOriginId: "existing", cachePolicyId: "existing-cache" },
    origins: [{ originId: "default", domainName: "placeholder.sst.dev", customOriginConfig: { originReadTimeout: 20 } }],
  };
  router.args.transform.cdn(cdn);
  expect(cdn.webAclId).toBeUndefined();
  expect(cdn.defaultCacheBehavior).toEqual({
    targetOriginId: "existing", cachePolicyId: "existing-cache", responseHeadersPolicyId: "header-policy",
  });
  expect(cdn.origins).toEqual([
    { originId: "default", domainName: "placeholder.sst.dev", customOriginConfig: { originReadTimeout: 60 } },
    {
      originId: "mcp-api",
      domainName: "abc123.lambda-url.us-west-2.on.aws",
      customHeaders: [{ name: "x-waka-edge-verify", value: "hmac:stage-secret:production:waka.im" }],
      customOriginConfig: { httpPort: 80, httpsPort: 443, originProtocolPolicy: "https-only", originReadTimeout: 60, originSslProtocols: ["TLSv1.2"] },
    },
  ]);
  expect(cdn.orderedCacheBehaviors).toHaveLength(8);
  expect(cdn.orderedCacheBehaviors.map((b: any) => b["pathPattern"])).toEqual([
    "/mcp",
    "/mcp/*",
    "/api",
    "/api/*",
    "/.well-known/oauth-protected-resource",
    "/.well-known/oauth-protected-resource/*",
    "/.well-known/oauth-authorization-server",
    "/.well-known/oauth-authorization-server/*",
  ]);
  expect(cdn.orderedCacheBehaviors[0]).toMatchObject({
    "pathPattern": "/mcp",
    targetOriginId: "mcp-api",
    compress: false,
    cachePolicyId: "4135ea2d-6df8-44a3-9df3-4b5a84be39ad",
    originRequestPolicyId: "b689b0a8-53d0-40ab-baf2-68738e2966ac",
    responseHeadersPolicyId: "header-policy",
    functionAssociations: [{ eventType: "viewer-request", functionArn: "arn:aws:cloudfront::123:function/McpAuthChallenge" }],
  });
  expect(cdn.orderedCacheBehaviors[2]).toMatchObject({
    "pathPattern": "/api",
    targetOriginId: "mcp-api",
    compress: false,
    cachePolicyId: "4135ea2d-6df8-44a3-9df3-4b5a84be39ad",
    originRequestPolicyId: "b689b0a8-53d0-40ab-baf2-68738e2966ac",
    responseHeadersPolicyId: "header-policy",
    functionAssociations: [{ eventType: "viewer-request", functionArn: "arn:aws:cloudfront::123:function/ApiViewerIp" }],
  });
  // Opt-in WAFv2 attaches in us-east-1 only when WAKA_WAF_ENABLED=1.
  resources.length = 0;
  const wafRouter = evaluate("waka.im", aws, sst, util, appMeta, "cert", "share rule", mcpStub, apiIpStub, deriveStub, "x-waka-edge-verify", fakeSecret, fakeApi, fakeBucket, "us-west-2", { env: { WAKA_WAF_ENABLED: "1" } });
  expect(resources).toContain("WafUsEast1Provider");
  expect(resources).toContain("PublicEdgeWaf");
  const wafCdn: Record<string, any> = { defaultCacheBehavior: {}, origins: [] };
  wafRouter.args.transform.cdn(wafCdn);
  expect(wafCdn.webAclId).toBe("arn:aws:wafv2:us-east-1:123:global/webacl/PublicEdgeWaf/abc");
  expect(responseHeadersArgs.securityHeadersConfig.contentSecurityPolicy.override).toBe(false);
  const csp = responseHeadersArgs.securityHeadersConfig.contentSecurityPolicy.contentSecurityPolicy as string;
  expect(csp).toContain("default-src 'self'");
  expect(csp).toContain("base-uri 'self'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).toContain("script-src 'self' https://challenges.cloudflare.com");
  expect(csp).toContain("connect-src 'self' blob: data: https://us.i.posthog.com https://eu.i.posthog.com https://waka-attachments-fixture.s3.us-west-2.amazonaws.com https://challenges.cloudflare.com");
  expect(csp).not.toContain("*.amazonaws.com");
  expect(csp).not.toContain("'unsafe-eval'");
  expect(responseHeadersArgs.securityHeadersConfig.strictTransportSecurity).toEqual({
    accessControlMaxAgeSec: 31536000,
    includeSubdomains: false,
    preload: false,
    override: true,
  });
  expect(sstConfig.slice(start, end)).toContain("includeSubdomains: false");
  expect(sstConfig.slice(start, end)).toContain("preload: false");
});

it('locks the API origin and enables proxy hop trust on the API only, never on workers or with a plaintext origin secret',()=>{
 const shared = sstConfig.slice(sstConfig.indexOf('const runtimeEnvironment'), sstConfig.indexOf('const jobWakeGroup'));
 const worker = sstConfig.slice(sstConfig.indexOf('const backgroundWorker ='), sstConfig.indexOf('const api ='));
 const api = sstConfig.slice(sstConfig.indexOf('const api ='), sstConfig.indexOf('const principleRefresh ='));
 expect(api).toContain('WAKA_EDGE_ORIGIN_LOCK: "1"');
 expect(api).toContain('WAKA_TRUSTED_PROXY_HOPS');
 expect(shared + worker).not.toContain('WAKA_EDGE_ORIGIN_LOCK');
 expect(shared + worker).not.toContain('WAKA_TRUSTED_PROXY_HOPS');
 expect(sstConfig).not.toContain('WAKA_ORIGIN_SECRET');
});

it('keeps WAKA_ADMIN_HUB and WAKA_ADMIN_EMAILS conditional and API-only', () => {
 const shared = sstConfig.slice(sstConfig.indexOf('const runtimeEnvironment'), sstConfig.indexOf('const jobWakeGroup'));
 const worker = sstConfig.slice(sstConfig.indexOf('const backgroundWorker ='), sstConfig.indexOf('const api ='));
 const api = sstConfig.slice(sstConfig.indexOf('const api ='), sstConfig.indexOf('const principleRefresh ='));
 expect(api).toContain('process.env.WAKA_ADMIN_HUB ? { WAKA_ADMIN_HUB: process.env.WAKA_ADMIN_HUB } : {}');
 expect(api).toContain('process.env.WAKA_ADMIN_EMAILS ? { WAKA_ADMIN_EMAILS: process.env.WAKA_ADMIN_EMAILS } : {}');
 expect(shared + worker).not.toContain('WAKA_ADMIN_HUB');
 expect(shared + worker).not.toContain('WAKA_ADMIN_EMAILS');
});

/* REPLACES "never wires WAKA_COHORTS" (2026-12-30): turning a program on took a change to this file on
   the day. It is wired now and OFF: only the founder's own setting, the exact word "1", turns it on. */
it('a program is off unless it is set to "1", and off it names nobody', () => {
 const shared = sstConfig.slice(sstConfig.indexOf('const runtimeEnvironment'), sstConfig.indexOf('const jobWakeGroup'));
 const line = shared.match(/\.\.\.\((process\.env\.WAKA_COHORTS .*)\),\n/)![1]!;
 const given = (env: Record<string, string>) => new Function('process', `return (${line})`)({ env }) as Record<string, string>;
 for (const off of [undefined, '', '0', 'true', 'on', ' 1']) expect(given({ WAKA_COHORT_ORGANIZERS: 'runner@example.test', ...(off === undefined ? {} : { WAKA_COHORTS: off }) }), String(off)).toEqual({});
 expect(given({ WAKA_COHORTS: '1', WAKA_COHORT_ORGANIZERS: 'runner@example.test' })).toEqual({ WAKA_COHORTS: '1', WAKA_COHORT_ORGANIZERS: 'runner@example.test' });
 expect(sstConfig.match(/WAKA_COHORTS: /g), 'given to the server and the worker from one place').toHaveLength(1);
});

it('routes /api, hosted MCP, and OAuth discovery directly to the raw Lambda Function URL without CloudFront loops or hijacking /.well-known deep links', () => {
 const apiFn = sstConfig.match(/new sst\.aws\.Function\("Api", \{([\s\S]*?)\n    \}\);/)?.[1] ?? '';
 expect(apiFn).not.toMatch(/url:\s*router[\s\S]*?router:\s*\{/);
 expect(sstConfig).toContain('router.route("/api", api.url, { readTimeout: "60 seconds" });');
 expect(sstConfig).toContain('router.route("/mcp", api.url, { readTimeout: "60 seconds" });');
 expect(sstConfig).toContain('router.route("/.well-known/oauth-protected-resource", api.url);');
 expect(sstConfig).toContain('router.route("/.well-known/oauth-authorization-server", api.url);');
 expect(sstConfig).not.toContain('router.route("/.well-known",');
});
