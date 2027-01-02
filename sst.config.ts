/// <reference path="./.sst/platform/config.d.ts" />

/**
 * SST v3 (Ion) application config.
 *
 * Responsibilities of this file (and only this file):
 *   - Declare SST Secrets for every credential the API needs at runtime.
 *     These are `sst secret set` -driven values, never committed, and only
 *     ever materialised inside the Lambda execution environment via the
 *     `link` mechanism below.
 *   - Stand up the runtime resources: a Bucket for attachment uploads, a
 *     Hono Function for the API, and a StaticSite for the Vite/React frontend.
 *   - Wire the Function's environment via `link` so the Hono handler can
 *     read each secret through `Resource.<name>.value` (or the matching
 *     uppercase env var SST injects automatically).
 *
 * Secrets bound to the Hono API Lambda
 * ------------------------------------
 *   GoogleClientId     → Google OAuth client id        (was AUTH_GOOGLE_ID)
 *   GoogleClientSecret → Google OAuth client secret    (was AUTH_GOOGLE_SECRET)
 *   SessionSecret      → cookie/session signing key    (was AUTH_SECRET)
 *   JwtSecret          → JWT signing key               (was JWT_SECRET)
 *   DbConnectionUrl    → Neon Postgres URL             (was DB_CONNECTION_URL)
 *   GeminiApiKey       → Gemini classifier key         (was GEMINI_API_KEY)
 *
 * Local dev workflow
 * ------------------
 *   1. One-time, per-stage:
 *        pnpm sst secret set GoogleClientId      "$AUTH_GOOGLE_ID"
 *        pnpm sst secret set GoogleClientSecret  "$AUTH_GOOGLE_SECRET"
 *        pnpm sst secret set SessionSecret       "$AUTH_SECRET"
 *        pnpm sst secret set JwtSecret           "$JWT_SECRET"
 *        pnpm sst secret set DbConnectionUrl     "$DB_CONNECTION_URL"
 *        pnpm sst secret set GeminiApiKey        "$GEMINI_API_KEY"
 *      (See docs/google-oauth-setup.md for how to provision the Google
 *      client id / secret in Google Cloud Console with the correct
 *      authorized redirect URIs for `sst dev`.)
 *
 *   2. `pnpm dev` (alias for `sst dev`) starts the StaticSite, the API
 *      Function URL, and the Bucket. The Function picks up each linked secret
 *      through `Resource.<name>.value` at request time.
 *
 * Why SST Secrets and not plain `environment: { ... }`?
 *   - Secrets are encrypted at rest in SSM Parameter Store, never end up in
 *     the CloudFormation template, and can be rotated without redeploying
 *     code. Plain `environment` values are visible to anyone with read
 *     access to the Lambda config.
 *   - `link` produces a typed `Resource` import the handler can rely on, so
 *     "did I spell the env var right?" becomes a compile error rather than
 *     a runtime 500.
 */

/**
 * AWS region the stack runs in. Pulled out as a module-scope constant so
 * the `app.providers.aws.region` declaration and the Lambda's
 * `ATTACHMENTS_REGION` env var (Sub-AC 3.4) can never drift apart — the
 * region the bucket is created in MUST match the region the SDK signs
 * presigned URLs against, otherwise SigV4 fails with a redirect / 301
 * "PermanentRedirect" at PUT time.
 */
const AWS_REGION = "us-west-2";
const PUBLIC_DOMAINS: Partial<Record<string, string>> = {
  development: "dev.waka.im",
  dev: "dev.waka.im",
  production: "waka.im",
};
const WAKA_CERT_ARN =
  "arn:aws:acm:us-east-1:182498323408:certificate/48bb8857-2759-4756-adae-5981a7e9e8b7";

export default $config({
  app(input) {
    return {
      name: "waka",
      // `removal: "remove"` for non-production stages so torn-down sandboxes
      // don't leave orphan AWS resources behind. Production (when it lands)
      // should be flipped to "retain".
      removal: input?.stage === "production" ? "retain" : "remove",
      home: "aws",
      providers: {
        aws: {
          // us-west-2 matches AWS_REGION_APP in .env so the dev S3 bucket
          // lives next to any future production bucket. Override per-stage
          // by editing AWS_REGION above and re-running `sst deploy`.
          region: AWS_REGION,
        },
      },
    };
  },

  async run() {
    const { default: scheduledWorkerEvent } = await import('./infra/background-worker-event.json');
    const isDevelopmentDomain = $app.stage === "development" || $app.stage === "dev";
    const isModelProfileStage = isDevelopmentDomain || $app.stage === "production";
    // Statements the API and worker have asked before travel in one trip, not
    // two. Its own name, so the deploy's own scripts never read it as theirs;
    // "0" puts production back on the plain transport.
    const preparedQueries = isDevelopmentDomain ||
      ($app.stage === "production" && process.env.WAKA_PRODUCTION_PREPARED_QUERIES !== "0");
    // -----------------------------------------------------------------------
    // Secrets
    //
    // Each secret is created once at deploy time and managed via the
    // `sst secret set` CLI. The values committed to .env are NOT used at
    // runtime — they are only there to seed local CLI commands and the
    // drizzle-kit migration runner (which reads DB_CONNECTION_URL directly
    // from .env to keep migrations decoupled from the SST stack).
    // -----------------------------------------------------------------------

    /** Google OAuth 2.0 client id from Google Cloud Console. */
    const googleClientId = new sst.Secret("GoogleClientId");

    /** Google OAuth 2.0 client secret. NEVER returned to the browser. */
    const googleClientSecret = new sst.Secret("GoogleClientSecret");

    /**
     * Session signing/encryption secret. Used to sign the OpenAuth session
     * cookie. Distinct from JwtSecret so we can rotate one without nuking
     * already-issued JWT bearer tokens (or vice versa).
     */
    const sessionSecret = new sst.Secret("SessionSecret");

    /** JWT signing key used by `lib/auth.ts:signSessionToken`. */
    const jwtSecret = new sst.Secret("JwtSecret");

    /** Neon Postgres connection URL (pooled, sslmode=require). */
    const dbConnectionUrl = new sst.Secret("DbConnectionUrl");

    /** Retained Gemini secret binding. */
    const geminiApiKey = new sst.Secret("GeminiApiKey");

    /** OpenRouter supplies Embedding2, audio and GIF/HEIF descriptions. */
    const openRouterApiKey = new sst.Secret("OpenRouterApiKey");
    const { hostedModelProfile } = await import('./infra/hosted-generation.mjs');
    const { SHARE_IN_INJECTION, WEB_FILE_OPTIONS, apiViewerIpCode, mcpAuthChallengeCode } = await import('./infra/share-in.mjs');
    const { deriveEdgeOriginToken, EDGE_ORIGIN_VERIFY_HEADER } = await import('./infra/edge-origin-token.mjs');
    const modelProfile = hostedModelProfile(isModelProfileStage ? process.env.WAKA_GENERATION_PROVIDER : undefined);
    const openAiApiKey = isModelProfileStage && modelProfile.WAKA_GENERATION_PROVIDER === "openai" ? new sst.Secret("OpenAiApiKey") : undefined;
    const anthropicApiKey = isModelProfileStage && modelProfile.WAKA_GENERATION_PROVIDER === "anthropic" ? new sst.Secret("AnthropicApiKey") : undefined;
    // Source-only conditional admission. No widget/site/credential is created
    // by this declaration; missing/invalid production mode closes NEW signup.
    const requestedSignupMode = process.env.WAKA_SIGNUP_ADMISSION;
    const signupAdmissionMode = $app.stage === "production"
      ? (requestedSignupMode === "off" || requestedSignupMode === "turnstile" ? requestedSignupMode : "closed")
      : (requestedSignupMode || "off");
    const turnstileSecret = isModelProfileStage && signupAdmissionMode === "turnstile" ? new sst.Secret("TurnstileSecret") : undefined;
    const tiroApiKey = isModelProfileStage && process.env.WAKA_TIRO === "on" ? new sst.Secret("TiroApiKey") : undefined;
    const apnsKeyP8 = isModelProfileStage && process.env.WAKA_APNS === "on" ? new sst.Secret("ApnsKeyP8") : undefined;
    const fcmServiceAccountJson = isModelProfileStage && process.env.WAKA_FCM === "on" ? new sst.Secret("FcmServiceAccountJson") : undefined;


    // -----------------------------------------------------------------------
    // Storage
    // -----------------------------------------------------------------------

    /**
     * Attachment bucket. Frontend uploads via presigned PUT; the API never
     * proxies bytes. Public read is *not* enabled — downloads will use
     * presigned GET URLs scoped to the authenticated user.
     *
     * CORS wiring (Sub-AC 3.4)
     * ------------------------
     * The browser PUTs directly to the bucket's regional virtual-hosted URL
     * (`https://<bucket>.s3.<region>.amazonaws.com/<key>`) using the URL
     * minted by `POST /attachments/presign`. That counts as a cross-origin
     * request from the StaticSite origin (`http://localhost:5173` in dev,
     * the CloudFront distribution in any future prod), so we need explicit
     * S3 CORS rules — without them every preflight OPTIONS fails and the
     * upload never leaves the browser.
     *
     * WHY `allowOrigins: ["*"]` IS NOT A HOLE — STATED SO AN AUDIT CAN CHECK IT
     * -------------------------------------------------------------------------
     * Re-examined on 2026-10-10 (every-ask audit #174) and deliberately left
     * as it is. The note this replaces said the same thing and was flagged
     * anyway, which was fair: it argued from intent ("deliberate", "cannot be
     * abused") rather than from the mechanism, and an auditor cannot check an
     * intention. The mechanism is checkable.
     *
     * CORS IS NOT AN AUTHORIZATION MECHANISM IN S3. A CORS rule decides one
     * thing: whether a browser will let script on page X read the response to
     * a request it was already permitted to make. It grants no access of its
     * own, and S3 attaches no ambient credential — no cookie, no session — to
     * a cross-origin request, so there is nothing for a permissive rule to
     * unlock. Authorization for every byte in this bucket comes from SigV4: a
     * signature over the method, the key, the content type and the byte count,
     * minted by the API Lambda, valid for five minutes, for an object under
     * the caller's own profile prefix, and only after a session check.
     *
     * So "what can be read cross-origin given the bucket's auth model?" has a
     * precise answer: exactly the objects the reader already holds a valid
     * presigned URL for, and nothing else. And whoever holds such a URL has no
     * need of a browser — `curl` honours no CORS rule, and neither does any
     * server-side fetch. Narrowing `allowOrigins` would therefore change
     * nothing about WHO can read an object. It would change only whether a
     * browser lets JavaScript see the bytes of a request that succeeds either
     * way.
     *
     * THE INVARIANT THIS RESTS ON, AND THE GATE THAT HOLDS IT. Every sentence
     * above is true only while the bucket itself is private — while there is
     * no unauthenticated request for CORS to be the last thing standing in
     * front of. Public read would end that: `access: "public"`, a bucket
     * policy with a `*` principal, or a CloudFront origin serving these keys
     * unsigned. So that, and not the origin list, is what is actually guarded:
     * `packages/api/test/sst-config-env.test.ts` asserts this bucket declares
     * no public access and no policy transform, and fails pointing back at
     * this comment if one is ever added. Widen the bucket and the gate makes
     * you come back here and pin the origins in the same change.
     *
     * WHAT PINNING THE ORIGINS WOULD COST, for completeness, because "harmless
     * and free" and "harmless but expensive" are different verdicts. Every
     * `sst dev` run can mint a fresh StaticSite URL, so the list would need a
     * deploy to follow dev around — and a stale list does not fail loudly, it
     * fails as "photo upload is broken for one developer". The native app
     * uploads from a WebView whose `Origin` is `capacitor://localhost` (see
     * `packages/api/src/lib/mobile-cors.ts`), or `null` on some iOS versions:
     * neither is an origin an S3 `AllowedOrigin` list matches reliably. The
     * trade is real breakage against no gain in access control.
     *
     * `exposeHeaders: ["ETag"]` lets the SPA read the upload's ETag back
     * from the PUT response, which is useful if we ever want to fingerprint
     * the object client-side before calling `POST /api/attachments`.
     */
    const attachmentsBucket = new sst.aws.Bucket("Attachments", {
      cors: {
        allowOrigins: ["*"],
        allowHeaders: ["*"],
        allowMethods: ["GET", "HEAD", "PUT", "POST", "DELETE"],
        exposeHeaders: ["ETag"],
        maxAge: "1 hour",
      },
    });

    /**
     * Vault bucket. User-meaning YAML documents live here as the source of
     * truth; the Postgres `documents` table is a rebuildable index over this
     * prefix.
     */
    const vaultBucket = new sst.aws.Bucket("Vault");
    const attachmentVersionPurgePermissions = $app.stage === "production" ? [
      { actions: ["s3:ListBucketVersions"], resources: [attachmentsBucket.arn] },
      { actions: ["s3:DeleteObjectVersion"], resources: [attachmentsBucket.arn.apply(arn => `${arn}/*`)] },
    ] : [];

    // -----------------------------------------------------------------------
    // Hono API Function
    //
    // The `link` array is the security boundary. Anything in here is
    // available to the handler via `Resource.<Name>.value`; anything not in
    // here is unreachable. That means a future engineer cannot accidentally
    // leak GeminiApiKey to the public StaticSite — they would have to add
    // it to a `link` here first, which shows up in code review.
    // -----------------------------------------------------------------------

    /**
     * IAM wiring for S3 presigned PUT (Sub-AC 3.4)
     * --------------------------------------------
     * Linking `attachmentsBucket` here does two things:
     *   1. Generates the typed `Resource.Attachments.{name,arn}` binding
     *      so handler code can resolve the bucket without hard-coding it.
     *   2. Attaches an IAM policy to the Lambda's execution role granting
     *      `s3:GetObject`, `s3:PutObject`, `s3:DeleteObject`, and
     *      `s3:ListBucket` scoped to this bucket only.
     *
     * That last point is what lets `getSignedUrl` actually mint a working
     * URL: SigV4 signing is local, but the *signing identity* is the
     * Lambda role, and S3 will reject the upload at PUT time if the role
     * is not authorized to PutObject on the bucket. A common failure mode
     * before this link existed was "presign returns 200, browser PUT
     * returns 403 SignatureDoesNotMatch / AccessDenied" — the signature
     * was fine, the role just had no permission.
     *
     */
    const publicDomain = PUBLIC_DOMAINS[$app.stage];
    const publicWebUrl = publicDomain ? `https://${publicDomain}` : undefined;
    const publicApiUrl = publicWebUrl;
    const runtimeLinks = [
      googleClientId,
      googleClientSecret,
      sessionSecret,
      jwtSecret,
      dbConnectionUrl,
      geminiApiKey,
      attachmentsBucket,
      vaultBucket,
    ];
    const runtimeEnvironment = {
      AUTH_GOOGLE_ID: googleClientId.value,
      AUTH_GOOGLE_SECRET: googleClientSecret.value,
      /* Sign in with Apple, Google's peer: public client ids (the web's
         Services ID and the app's bundle id), so a deploy variable rather
         than a Secret. Unset, Apple is hidden and its routes answer 404.
         No Apple private key: no refresh token is ever exchanged or kept
         (docs/operations/sign-in-with-apple.md). */
      ...(process.env.WAKA_APPLE_CLIENT_IDS ? { WAKA_APPLE_CLIENT_IDS: process.env.WAKA_APPLE_CLIENT_IDS } : {}),
      AUTH_SECRET: sessionSecret.value,
      JWT_SECRET: jwtSecret.value,
      DB_CONNECTION_URL: dbConnectionUrl.value,
      GEMINI_API_KEY: geminiApiKey.value,
      OPENROUTER_API_KEY: openRouterApiKey.value,
      OPENROUTER_GENERATION_MODEL: "deepseek/deepseek-v4.1-flash-1017",
      WAKA_MODEL_SYNTHESIZE: "openai/gpt-6.1-terra",
      WAKA_MODEL_TOP_OF_MIND_REVIEW: "openai/gpt-6.1-terra",
      ...(process.env.WAKA_OPENROUTER_DATA_COLLECTION ? { WAKA_OPENROUTER_DATA_COLLECTION: process.env.WAKA_OPENROUTER_DATA_COLLECTION } : {}),
      ...(process.env.WAKA_OPENROUTER_REQUIRE_ZDR ? { WAKA_OPENROUTER_REQUIRE_ZDR: process.env.WAKA_OPENROUTER_REQUIRE_ZDR } : {}),
      // Owner-approved Chat on production and development, shared by API/worker.
      // An explicit deployment override can pause new replies without dropping data.
      WAKA_CONVERSATION_REPLIES: (isDevelopmentDomain || $app.stage === "production") && process.env.WAKA_CONVERSATION_REPLIES !== "0" ? "1" : "0",
      // The lines of theirs to pick from for the film of their season (2026-12-29). OFF unless set
      // to "1": off, its address does not exist. It keeps nothing and calls no model.
      WAKA_REPORT: process.env.WAKA_REPORT === "1" ? "1" : "0",
      // An old question something they saved since answers (2026-12-29). OFF unless set to "1":
      // the privacy policy must first say WAKA keeps which questions a person was shown.
      WAKA_ASKED_BEFORE: process.env.WAKA_ASKED_BEFORE === "1" ? "1" : "0",
      // Another reading for someone who has read all of theirs and saved nothing (docs/generation.md,
      // "A new thought from old inspirations"). OFF until the founder turns it on: nobody's act pays for it.
      WAKA_NEW_FROM_OLD: process.env.WAKA_NEW_FROM_OLD === "1" ? "1" : "0",
      // A program for the people who come together (docs/operations/the-week-runbook.md, "The one
      // switch"). It shows people to each other, so it is the founder's: OFF unless set to "1", and
      // off it names nobody. Shared, because the worker writes the evening line.
      ...(process.env.WAKA_COHORTS === "1" ? { WAKA_COHORTS: "1", WAKA_COHORT_ORGANIZERS: process.env.WAKA_COHORT_ORGANIZERS || "" } : {}),
      WAKA_MODEL_CHAT: "deepseek/deepseek-v4.1-flash-1017",
      ...(isModelProfileStage ? modelProfile : {}),
      ...(openAiApiKey ? { OPENAI_API_KEY: openAiApiKey.value } : {}),
      ...(anthropicApiKey ? { ANTHROPIC_API_KEY: anthropicApiKey.value } : {}),
      ATTACHMENTS_BUCKET: attachmentsBucket.name,
      ATTACHMENTS_REGION: AWS_REGION,
      WAKA_VAULT_BUCKET: vaultBucket.name,
      NODE_ENV: "production",
      WAKA_STAGE: $app.stage,
      WAKA_VAULT_PREFIX: "vault/",
      WAKA_VAULT_REGION: AWS_REGION,
      ...(publicApiUrl ? { PUBLIC_API_URL: publicApiUrl } : {}),
      ...(publicWebUrl ? { PUBLIC_WEB_URL: publicWebUrl } : {}),
      ...(isDevelopmentDomain
        ? {
            WAKA_ENABLE_ADMIN_ROUTES: "true",
            WAKA_SHOW_INTERNAL_STATUS: "true",
            WAKA_ENABLE_BACKGROUND_JOBS_ADMIN: "true",
          }
        : {}),
    };

    /**
     * The background worker, defined before the API so the API can hold a
     * reference to it.
     *
     * Work is *pushed* here: enqueueing wakes this function directly, so a
     * capture starts deriving in the same second rather than waiting for the
     * next sweep. The cron below is only a safety net, which is what lets it
     * run daily instead of every minute — and a queue nobody is polling is a
     * database that can go to sleep.
     */
    const jobWakeGroup = new aws.scheduler.ScheduleGroup("ReadingWakeGroup", {});
    const jobWakeRole = new aws.iam.Role("ReadingWakeRole", {
      assumeRolePolicy: jobWakeGroup.arn.apply(arn => JSON.stringify({ Version: "2012-10-17", Statement: [{
        Effect: "Allow", Principal: { Service: "scheduler.amazonaws.com" }, Action: "sts:AssumeRole",
        Condition: { ArnEquals: { "aws:SourceArn": arn } },
      }] })),
    });
    const productionAlerts = $app.stage === "production" ? createProductionAlertResources() : undefined;
    const backgroundWorker = new sst.aws.Function("BackgroundWorker", {
      handler: "packages/api/src/background-worker.handler",
      logging: { retention: "1 month" },
      // Enqueue wakes may return a retry signal for a still-pending transient
      // failure. Native async deliveries are bounded; Postgres remains the
      // authority for due times, attempts, leases and model budgets.
      retries: 2,
      timeout: "14 minutes",
      link: runtimeLinks,
      environment: {
        ...runtimeEnvironment,
        WAKA_BACKGROUND_JOB_CRON_LIMIT: "25",
        ...(productionAlerts ? { WAKA_JOB_ALERT_RELAY_ARN: productionAlerts.jobAlert.arn } : {}),
        ...(preparedQueries ? { WAKA_DB_PREPARED_QUERIES: "1" } : {}),
        WAKA_BACKGROUND_JOB_WAKE_GROUP: jobWakeGroup.name,
        WAKA_BACKGROUND_JOB_WAKE_ROLE: jobWakeRole.arn,
      },
      permissions: [
        ...attachmentVersionPurgePermissions,
        { actions: ["scheduler:CreateSchedule", "scheduler:DeleteSchedule"], resources: [jobWakeGroup.arn.apply(arn => arn.replace(":schedule-group/", ":schedule/") + "/waka-job-*")] },
        { actions: ["iam:PassRole"], resources: [jobWakeRole.arn] },
        ...(productionAlerts ? [{ actions: ["lambda:InvokeFunction"], resources: [productionAlerts.jobAlert.arn] }] : []),
      ],
    });

    new aws.iam.RolePolicy("ReadingWakeInvoke", {
      role: jobWakeRole.id,
      policy: backgroundWorker.arn.apply(arn => JSON.stringify({ Version: "2012-10-17", Statement: [{
        Effect: "Allow", Action: "lambda:InvokeFunction", Resource: arn,
      }] })),
    });

    const api = new sst.aws.Function("Api", {
      handler: "packages/api/src/lambda.handler",
      logging: { retention: "1 month" },
      url: publicDomain
        ? {
            // Hono owns the exact native-origin policy on the shared domain.
            // Function URL's default wildcard appends a second allow-origin
            // header, which browsers reject even when both layers allow it.
            // Do NOT attach `router` inside `Function.url`: SST overrides
            // `api.url` with the Router's own domain when `url.router` is set,
            // which causes additional `router.route(..., api.url)` calls (/mcp,
            // /.well-known/oauth-*) to loop back into CloudFront (403). Keep
            // `api.url` as the raw Lambda Function URL and register all four
            // API prefixes via `router.route(...)` below.
            cors: false,
          }
        : true,
      link: runtimeLinks,
      // Fallback environment names so the existing Hono code that reads
      // `process.env.JWT_SECRET` / `process.env.DB_CONNECTION_URL` keeps
      // working without a refactor. SST also exposes the same values as
      // `Resource.<Name>.value` for new code paths.
      //
      // ATTACHMENTS_BUCKET / ATTACHMENTS_REGION are exposed explicitly
      // (Sub-AC 3.4) so the presign route in `packages/api/src/routes/
      // attachments.ts` can resolve the bucket name and region without
      // depending on SST's auto-injected `SST_RESOURCE_Attachments` JSON
      // env var. That keeps the handler unit-testable outside Lambda
      // (vitest / smoke runs) where the SST env is not present.
      environment: {
        ...runtimeEnvironment,
        WAKA_SIGNUP_ADMISSION: signupAdmissionMode,
        ...Object.fromEntries(["WAKA_SIGNUP_VERIFY_HOUR","WAKA_SIGNUP_VERIFY_DAY","WAKA_SIGNUP_CREATE_HOUR","WAKA_SIGNUP_CREATE_DAY"]
          .filter(name => process.env[name] !== undefined && process.env[name] !== "")
          .map(name => [name,process.env[name]])),
        ...(turnstileSecret ? {
          WAKA_TURNSTILE_SITE_KEY: process.env.WAKA_TURNSTILE_SITE_KEY || "",
          WAKA_TURNSTILE_SECRET: turnstileSecret.value,
        } : {}),
        ...(tiroApiKey ? { TIRO_API_KEY: tiroApiKey.value } : {}),
        ...(apnsKeyP8 ? {
          APNS_KEY_P8: apnsKeyP8.value,
          WAKA_APNS_KEY_ID: process.env.WAKA_APNS_KEY_ID || "",
          WAKA_APNS_TEAM_ID: process.env.WAKA_APNS_TEAM_ID || "",
          WAKA_APNS_BUNDLE_ID: process.env.WAKA_APNS_BUNDLE_ID || (isDevelopmentDomain ? "im.waka.app.dev" : "im.waka.app"),
          ...(process.env.WAKA_APNS_SANDBOX ? { WAKA_APNS_SANDBOX: process.env.WAKA_APNS_SANDBOX } : {}),
        } : {}),
        ...(fcmServiceAccountJson ? { FCM_SERVICE_ACCOUNT_JSON: fcmServiceAccountJson.value } : {}),
        // Which function to wake when work is enqueued. Absent (local, tests)
        // means the in-process drain owns it instead.
        WAKA_BACKGROUND_WORKER_FUNCTION: backgroundWorker.name,
        ...(preparedQueries ? { WAKA_DB_PREPARED_QUERIES: "1" } : {}),
        // Only freshly inserted empty human profiles enroll. Existing profiles
        // retain their selected space until their separately fenced cutover.
        ...((isDevelopmentDomain || $app.stage === "production")
          ? { WAKA_ENROLL_NEW_EMPTY_HUMAN_EMBEDDING_2: "1" } : {}),
        // Dedicated production-safe /admin hub gate (distinct from WAKA_ENABLE_ADMIN_ROUTES).
        // Forwarded only to the API Lambda when explicitly set for that stage.
        ...(process.env.WAKA_ADMIN_HUB ? { WAKA_ADMIN_HUB: process.env.WAKA_ADMIN_HUB } : {}),
        ...(process.env.WAKA_ADMIN_EMAILS ? { WAKA_ADMIN_EMAILS: process.env.WAKA_ADMIN_EMAILS } : {}),
        // Lock the public API Function URL to CloudFront via the derived
        // `x-waka-edge-verify` origin custom header and enable unforgeable
        // per-IP throttling (`x-waka-viewer-ip` from CloudFront `event.viewer.ip`).
        // Set `WAKA_TRUSTED_PROXY_HOPS=off` in stage variables if a single-NAT
        // venue Wi-Fi event requires temporarily suspending source-IP buckets.
        ...(publicDomain ? {
          WAKA_EDGE_ORIGIN_LOCK: "1",
          ...(process.env.WAKA_TRUSTED_PROXY_HOPS === "off"
            ? {}
            : { WAKA_TRUSTED_PROXY_HOPS: process.env.WAKA_TRUSTED_PROXY_HOPS || "1" }),
        } : {}),
        WAKA_BACKGROUND_JOB_WAKE_GROUP: jobWakeGroup.name,
      },
      // Waking the worker is the whole point of the push model; without this
      // the invoke fails and every job waits for the daily safety net.
      permissions: [
        ...attachmentVersionPurgePermissions,
        { actions: ["scheduler:DeleteSchedule"], resources: [jobWakeGroup.arn.apply(arn => arn.replace(":schedule-group/", ":schedule/") + "/waka-job-*")] },
        {
          actions: ["lambda:InvokeFunction"],
          resources: [backgroundWorker.arn],
        },
      ],
      // Group readings are bounded but intentionally synthesize across
      // several members and can take longer than Lambda's short default on a
      // cold or first/backfill pass. The browser keeps an explicit reading
      // state visible for this request.
      timeout: "60 seconds",
    });

    const responseHeaders = publicDomain
      ? new aws.cloudfront.ResponseHeadersPolicy("PublicResponseHeaders", {
          securityHeadersConfig: {
            contentSecurityPolicy: {
              // `override: false` preserves route-specific CSPs such as
              // `/api/auth/apple/callback`'s per-request nonce policy while
              // applying this default policy to the S3 SPA and all other
              // responses that do not emit their own CSP header.
              // `connect-src` pins exclusively to our regional S3 bucket rather
              // than `*.amazonaws.com` (security review, 2027-01-02).
              contentSecurityPolicy: attachmentsBucket.name.apply((bucket) => [
                "default-src 'self'",
                "base-uri 'self'",
                "frame-ancestors 'none'",
                "object-src 'none'",
                "script-src 'self' https://challenges.cloudflare.com",
                "style-src 'self' 'unsafe-inline'",
                "img-src 'self' data: blob: https:",
                "media-src 'self' data: blob: https:",
                "font-src 'self' data:",
                `connect-src 'self' blob: data: https://us.i.posthog.com https://eu.i.posthog.com https://${bucket}.s3.${AWS_REGION}.amazonaws.com https://challenges.cloudflare.com`,
                "frame-src https://challenges.cloudflare.com",
                "form-action 'self' https://accounts.google.com https://appleid.apple.com",
                "worker-src 'self' blob:",
                "manifest-src 'self'",
              ].join("; ")),
              override: false,
            },
            contentTypeOptions: { override: true },
            frameOptions: { frameOption: "DENY", override: true },
            referrerPolicy: { referrerPolicy: "strict-origin-when-cross-origin", override: true },
            strictTransportSecurity: {
              accessControlMaxAgeSec: 31536000,
              includeSubdomains: false,
              preload: false,
              override: true,
            },
          },
          customHeadersConfig: {
            items: [{
              header: "Permissions-Policy",
              value: "geolocation=(), payment=(), usb=()",
              override: true,
            }],
          },
        })
      : undefined;

    const mcpAuthChallenge = publicDomain
      ? new aws.cloudfront.Function("McpAuthChallenge", {
          runtime: "cloudfront-js-2.0",
          publish: true,
          code: mcpAuthChallengeCode(publicDomain),
        })
      : undefined;

    const apiViewerIp = publicDomain
      ? new aws.cloudfront.Function("ApiViewerIp", {
          runtime: "cloudfront-js-2.0",
          publish: true,
          code: apiViewerIpCode(),
        })
      : undefined;

    const edgeOriginToken = publicDomain
      ? sessionSecret.value.apply((secret) => deriveEdgeOriginToken(secret, $app.stage, publicDomain))
      : undefined;

    // Optional CloudFront WAFv2 IP rate-limiting WebACL (us-east-1, CLOUDFRONT
    // scope). Opt-in via `WAKA_WAF_ENABLED=1` because AWS WAFv2 incurs a fixed
    // monthly fee (~$9/mo/stage) against the $5/mo AWS budget alert.
    const wafProvider = publicDomain && process.env.WAKA_WAF_ENABLED === "1"
      ? new aws.Provider("WafUsEast1Provider", { region: "us-east-1" })
      : undefined;
    const wafWebAcl = publicDomain && wafProvider
      ? new aws.wafv2.WebAcl("PublicEdgeWaf", {
          scope: "CLOUDFRONT",
          defaultAction: { allow: {} },
          visibilityConfig: {
            cloudWatchMetricsEnabled: true,
            metricName: `waka-${$app.stage}-edge-waf`,
            sampledRequestsEnabled: false,
          },
          rules: [
            {
              name: "RateLimitAuth",
              priority: 1,
              action: { block: { customResponse: { responseCode: 429 } } },
              visibilityConfig: { cloudWatchMetricsEnabled: true, metricName: `waka-${$app.stage}-waf-auth`, sampledRequestsEnabled: false },
              statement: {
                rateBasedStatement: {
                  limit: 100,
                  aggregateKeyType: "IP",
                  scopeDownStatement: {
                    byteMatchStatement: {
                      fieldToMatch: { uriPath: {} },
                      positionalConstraint: "STARTS_WITH",
                      searchString: "/api/auth/",
                      textTransformations: [{ priority: 0, type: "LOWERCASE" }],
                    },
                  },
                },
              },
            },
            {
              name: "RateLimitOAuth",
              priority: 2,
              action: { block: { customResponse: { responseCode: 429 } } },
              visibilityConfig: { cloudWatchMetricsEnabled: true, metricName: `waka-${$app.stage}-waf-oauth`, sampledRequestsEnabled: false },
              statement: {
                rateBasedStatement: {
                  limit: 100,
                  aggregateKeyType: "IP",
                  scopeDownStatement: {
                    byteMatchStatement: {
                      fieldToMatch: { uriPath: {} },
                      positionalConstraint: "STARTS_WITH",
                      searchString: "/api/oauth/",
                      textTransformations: [{ priority: 0, type: "LOWERCASE" }],
                    },
                  },
                },
              },
            },
            {
              name: "RateLimitMcp",
              priority: 3,
              action: { block: { customResponse: { responseCode: 429 } } },
              visibilityConfig: { cloudWatchMetricsEnabled: true, metricName: `waka-${$app.stage}-waf-mcp`, sampledRequestsEnabled: false },
              statement: {
                rateBasedStatement: {
                  limit: 300,
                  aggregateKeyType: "IP",
                  scopeDownStatement: {
                    byteMatchStatement: {
                      fieldToMatch: { uriPath: {} },
                      positionalConstraint: "STARTS_WITH",
                      searchString: "/mcp",
                      textTransformations: [{ priority: 0, type: "LOWERCASE" }],
                    },
                  },
                },
              },
            },
            {
              name: "RateLimitGlobalIp",
              priority: 4,
              action: { block: { customResponse: { responseCode: 429 } } },
              visibilityConfig: { cloudWatchMetricsEnabled: true, metricName: `waka-${$app.stage}-waf-global`, sampledRequestsEnabled: false },
              statement: {
                rateBasedStatement: {
                  limit: 2000,
                  aggregateKeyType: "IP",
                },
              },
            },
          ],
        }, { provider: wafProvider })
      : undefined;

    const router = publicDomain && responseHeaders && mcpAuthChallenge && apiViewerIp && edgeOriginToken
      ? new sst.aws.Router("Router", {
          // A picture shared while the phone has no share worker (infra/share-in.mjs).
          // Keep Router's viewerRequest minimal — SST's base router function is
          // already ~9.8 KB out of CloudFront's 10,240-byte hard limit.
          edge: {
            viewerRequest: { injection: SHARE_IN_INJECTION },
          },
          transform: {
            cdn: (args) => {
              if (wafWebAcl) {
                args.webAclId = wafWebAcl.arn;
              }
              args.defaultCacheBehavior = $util.all([args.defaultCacheBehavior, responseHeaders.id])
                .apply(([behavior, responseHeadersPolicyId]) => ({ ...behavior, responseHeadersPolicyId }));
              args.origins = $util.all([args.origins ?? [], api.url, edgeOriginToken]).apply(([origins, apiUrl, verifyToken]) => [
                ...origins.map((origin) =>
                  origin.customOriginConfig
                    ? { ...origin, customOriginConfig: { ...origin.customOriginConfig, originReadTimeout: 60 } }
                    : origin,
                ),
                {
                  originId: "mcp-api",
                  domainName: new URL(apiUrl).hostname,
                  customHeaders: [
                    { name: EDGE_ORIGIN_VERIFY_HEADER, value: verifyToken },
                  ],
                  customOriginConfig: {
                    httpPort: 80,
                    httpsPort: 443,
                    originProtocolPolicy: "https-only",
                    originReadTimeout: 60,
                    originSslProtocols: ["TLSv1.2"],
                  },
                },
              ]);
              // Dedicated ordered behaviors route /mcp, /api, and OAuth 2.1
              // discovery directly to the `mcp-api` origin with CloudFront's
              // `x-waka-edge-verify` origin secret header and `x-waka-viewer-ip`
              // viewer-request stamping. `/mcp` additionally enforces the
              // RFC 9728 401 challenge at the edge without waking Lambda.
              args.orderedCacheBehaviors = $util.all([
                args.orderedCacheBehaviors ?? [],
                responseHeaders.id,
                mcpAuthChallenge.arn,
                apiViewerIp.arn,
              ])
                .apply(([behaviors, responseHeadersPolicyId, mcpFunctionArn, apiIpFunctionArn]) => {
                  const apiBehavior = (pathPattern, functionArn) => ({
                    pathPattern,
                    targetOriginId: "mcp-api",
                    viewerProtocolPolicy: "redirect-to-https",
                    allowedMethods: ["DELETE", "GET", "HEAD", "OPTIONS", "PATCH", "POST", "PUT"],
                    cachedMethods: ["GET", "HEAD"],
                    compress: false,
                    // AWS Managed-CachingDisabled
                    cachePolicyId: "4135ea2d-6df8-44a3-9df3-4b5a84be39ad",
                    // AWS Managed-AllViewerExceptHostHeader
                    originRequestPolicyId: "b689b0a8-53d0-40ab-baf2-68738e2966ac",
                    responseHeadersPolicyId,
                    functionAssociations: [{ eventType: "viewer-request", functionArn }],
                  });
                  return [
                    ...behaviors,
                    ...["/mcp", "/mcp/*"].map((pathPattern) => apiBehavior(pathPattern, mcpFunctionArn)),
                    ...[
                      "/api",
                      "/api/*",
                      "/.well-known/oauth-protected-resource",
                      "/.well-known/oauth-protected-resource/*",
                      "/.well-known/oauth-authorization-server",
                      "/.well-known/oauth-authorization-server/*",
                    ].map((pathPattern) => apiBehavior(pathPattern, apiIpFunctionArn)),
                  ];
                });
            },
          },
          domain: {
            name: publicDomain,
            // Route53 already has live waka.im/dev.waka.im records from the
            // legacy CloudFront distributions. Let SST attach the CloudFront
            // alias using the existing ACM cert, then manually UPSERT
            // Route53 after deployment to avoid unmanaged-record conflicts.
            dns: false,
            cert: WAKA_CERT_ARN,
          },
        })
      : undefined;

    // Route /api, Hosted Remote MCP (/mcp), and OAuth 2.1 discovery metadata
    // (RFC 9728 & RFC 8414) directly to the raw Lambda Function URL (`api.url`).
    // Route only these exact prefixes — never wildcard /.well-known — so
    // StaticSite keeps /.well-known/apple-app-site-association and
    // assetlinks.json free for mobile universal/app links.
    if (router) {
      router.route("/api", api.url, { readTimeout: "60 seconds" });
      router.route("/mcp", api.url, { readTimeout: "60 seconds" });
      router.route("/.well-known/oauth-protected-resource", api.url);
      router.route("/.well-known/oauth-authorization-server", api.url);
    }

    /**
     * Layer 4's clock. Principles are generated once per day and ONLY here —
     * midnight PST (fixed 08:00 UTC; EventBridge crons do not shift with
     * DST, so summer runs land at 01:00 Pacific — documented, not hidden).
     * The owner's decision: nothing else may trigger generation, and a
     * source-scan test pins the enqueue to this handler.
     */
    const principleRefresh = new sst.aws.Cron("PrincipleRefresh", {
      schedule: "cron(0 8 * * ? *)",
      enabled: true,
      function: {
        handler: "packages/api/src/principle-refresh.handler",
        logging: { retention: "1 month" },
        timeout: "14 minutes",
        link: runtimeLinks,
        environment: runtimeEnvironment,
      },
    });

    /**
     * The safety net, not the mechanism.
     *
     * Everything normal is pushed: the API wakes the worker on enqueue, and
     * the worker drains until the queue is dry, so the derive → synthesize
     * chain completes in one invocation. What is left for a sweep is only the
     * error path — a job whose backoff outlived its invocation, a row locked
     * by a worker that died, an enqueue whose wake-up call itself failed.
     *
     * Daily rather than every minute because a minute-by-minute poll is a
     * query every minute forever, which keeps a serverless Postgres awake
     * around the clock for an app that is idle most of it. Cost aside, the
     * poll was also *slower* than pushing: it added up to a minute before a
     * capture began deriving.
     */
    const dailyDrain = new sst.aws.Cron("BackgroundJobDrain", {
      schedule: "rate(1 day)",
      event: scheduledWorkerEvent,
      enabled: true,
      function: backgroundWorker.arn,
    });

    // Completed PUTs can arrive after URL expiry and an earlier DELETE.
    // Event-driven, with a durable DLQ; no new idle database polling cron.
    const objectEventDlq = new sst.aws.Queue("AttachmentObjectEventsDlq", {
      transform: { queue: { messageRetentionSeconds: 1209600 } },
    });
    const objectEvents = new sst.aws.Queue("AttachmentObjectEvents", {
      visibilityTimeout: "3 minutes",
      dlq: { queue: objectEventDlq.arn, retry: 5 },
      transform: { queue: { messageRetentionSeconds: 1209600 } },
    });
    if ($app.stage !== "production") new aws.cloudwatch.MetricAlarm("AttachmentObjectEventsDlqAlarm", {
      namespace: "AWS/SQS", metricName: "ApproximateNumberOfMessagesVisible",
      dimensions: { QueueName: objectEventDlq.nodes.queue.name },
      statistic: "Maximum", period: 300, evaluationPeriods: 1, threshold: 0,
      comparisonOperator: "GreaterThanThreshold", treatMissingData: "notBreaching",
      // An absent destination is an OPEN delivery gate, never a delivered alert.
      alarmActions: process.env.WAKA_OPERATIONS_ALERT_TOPIC_ARN ? [process.env.WAKA_OPERATIONS_ALERT_TOPIC_ARN] : [],
    });
    // The legacy Bucket.subscribeQueue helper's shared policy also permits SNS
    // and EventBridge, without source conditions. Bind this new receiver only
    // to this bucket/account to prevent cross-account event/cost injection.
    const objectEventsSendPolicy = new aws.sqs.QueuePolicy("AttachmentObjectEventsSendPolicy", {
      queueUrl: objectEvents.url,
      policy: aws.iam.getPolicyDocumentOutput({ statements: [{
        effect: "Allow", actions: ["sqs:SendMessage"], resources: [objectEvents.arn],
        principals: [{ type: "Service", identifiers: ["s3.amazonaws.com"] }],
        conditions: [
          { test: "ArnEquals", variable: "aws:SourceArn", values: [attachmentsBucket.arn] },
          { test: "StringEquals", variable: "aws:SourceAccount", values: [aws.getCallerIdentityOutput().accountId] },
        ],
      }] }).json,
    });
    new aws.s3.BucketNotification("AttachmentObjectEventsNotification", {
      bucket: attachmentsBucket.name,
      queues: [{ queueArn: objectEvents.arn, events: ["s3:ObjectCreated:*"] }],
    }, { dependsOn: [objectEventsSendPolicy] });
    const objectEventSubscriber = objectEvents.subscribe({
      handler: "packages/api/src/attachment-object-events.handler",
      logging: { retention: "1 month" },
      timeout: "30 seconds",
      // The event handler performs its reference/closure checks in SQL.
      link: [dbConnectionUrl],
      permissions: [
        { actions: ["s3:DeleteObject"], resources: [attachmentsBucket.arn.apply(arn => `${arn}/*`)] },
        ...attachmentVersionPurgePermissions,
      ],
      // This consumer is assumed by Lambda only; no human/account-root trust.
      transform: { role: { assumeRolePolicy: JSON.stringify({
        Version: "2012-10-17", Statement: [{ Effect: "Allow", Action: "sts:AssumeRole",
          Principal: { Service: "lambda.amazonaws.com" } }],
      }) } },
      environment: { DB_CONNECTION_URL: dbConnectionUrl.value, ATTACHMENTS_BUCKET: attachmentsBucket.name, ATTACHMENTS_REGION: AWS_REGION, WAKA_STAGE: $app.stage },
    }, { batch: { size: 1, partialResponses: true } });

    // No idle queue polling: the former 15-minute recovery cron woke the
    // serverless database 96 times/day. Enqueue wakes and the daily sweep
    // above handle background work; recovery inspection is operator-invoked.

    // Console alarms exist without a notification recipient. An explicit SNS
    // topic is required before any alert is sent outside CloudWatch.
    if (isDevelopmentDomain) {
      const topic = process.env.WAKA_ALERT_SNS_TOPIC_ARN;
      if (topic && !/^arn:aws:sns:us-west-2:\d{12}:[A-Za-z0-9_-]{1,256}(?:\.fifo)?$/.test(topic)) {
        throw new Error("WAKA_ALERT_SNS_TOPIC_ARN must be an explicit us-west-2 SNS topic ARN.");
      }
      for (const [name, metricName, comparisonOperator, threshold, treatMissingData] of [
        ["QueueOverdue", "OverdueJobs", "GreaterThanThreshold", 0, "notBreaching"],
        ["QueueExhausted", "ExhaustedLeases", "GreaterThanThreshold", 0, "notBreaching"],
      ] as const) {
        new aws.cloudwatch.MetricAlarm(name, {
          namespace: "WAKA/QueueRecovery", metricName, dimensions: { Stage: $app.stage },
          comparisonOperator, threshold, period: 900, evaluationPeriods: 2,
          statistic: "Maximum", treatMissingData,
          alarmActions: topic ? [topic] : [], okActions: topic ? [topic] : [],
        });
      }
    }

    // Production-only monitoring. These resources are shared by terminal job and alarm delivery.
    function createProductionAlertResources() {
      const discord = new sst.Secret("DiscordWebhookUrl");
      const deliveryTable = new aws.dynamodb.Table("MonitorDelivery", {
        billingMode: "PAY_PER_REQUEST", hashKey: "id", attributes: [{ name: "id", type: "S" }],
        ttl: { attributeName: "expires", enabled: true },
      });
      // The worker can invoke only this typed incident handler. The alarm and
      // budget handlers retain their original service-only ingress policies.
      const jobAlert = new sst.aws.Function("JobFailureAlert", {
        handler: "packages/api/src/monitoring/job-alert.handler", timeout: "15 seconds", memory: "128 MB",
        logging: { retention: "2 weeks" }, retries: 0, link: [discord],
        environment: { WAKA_STAGE: "production", MONITOR_TABLE: deliveryTable.name, WAKA_DISCORD_WEBHOOK_URL: discord.value },
        permissions: [{ actions: ["dynamodb:PutItem", "dynamodb:GetItem", "dynamodb:UpdateItem"], resources: [deliveryTable.arn], conditions: [
          { test: "ForAllValues:StringLike", variable: "dynamodb:LeadingKeys", values: ["event:job:*"] },
          { test: "Null", variable: "dynamodb:LeadingKeys", values: ["false"] },
        ] }],
        transform: { role: { assumeRolePolicy: JSON.stringify({
          Version: "2012-10-17", Statement: [{ Effect: "Allow", Action: "sts:AssumeRole",
            Principal: { Service: "lambda.amazonaws.com" } }],
        }) } },
      });
      return { discord, deliveryTable, jobAlert };
    }

    // Production-only monitoring. These functions have no runtimeLinks: no
    // memory database, model, account/auth, or attachment-store credentials.
    let monitoringOutputs = {};
    if ($app.stage === "production") {
      const { alarmLabels } = await import("./packages/api/src/monitoring/protocol");
      const caller = aws.getCallerIdentityOutput();
      const { discord, deliveryTable, jobAlert } = productionAlerts!;
      const deliveryDlq = new aws.sqs.Queue("MonitorDeliveryDlq", { messageRetentionSeconds: 1209600, sqsManagedSseEnabled: true });
      const relay = new sst.aws.Function("MonitorRelay", {
        handler: "packages/api/src/monitoring/relay.handler", timeout: "20 seconds", memory: "128 MB",
        logging: { retention: "2 weeks" }, retries: 2,
        link: [discord],
        environment: { WAKA_STAGE: "production", MONITOR_ACCOUNT: caller.accountId, MONITOR_TABLE: deliveryTable.name, MONITOR_SEND_GATE: "alarm-head-v1", WAKA_DISCORD_WEBHOOK_URL: discord.value },
        permissions: [
          { actions: ["dynamodb:PutItem", "dynamodb:GetItem", "dynamodb:UpdateItem"], resources: [deliveryTable.arn], conditions: [
            { test: "ForAllValues:StringLike", variable: "dynamodb:LeadingKeys", values: ["event:*", "head:waka-production-*"] },
            { test: "Null", variable: "dynamodb:LeadingKeys", values: ["false"] },
          ] },
          { actions: ["sqs:SendMessage"], resources: [deliveryDlq.arn] },
        ],
        // Per-alarm DynamoDB leases serialize competing states; no account-level
        // concurrency reservation or cross-alarm bottleneck is required.
        transform: { role: { assumeRolePolicy: JSON.stringify({
          Version: "2012-10-17", Statement: [{ Effect: "Allow", Action: "sts:AssumeRole",
            Principal: { Service: "lambda.amazonaws.com" } }],
        }) }, eventInvokeConfig: {
          maximumEventAgeInSeconds: 3600, destinationConfig: { onFailure: { destination: deliveryDlq.arn } },
        } },
      });
      const probe = new sst.aws.Function("AvailabilityProbe", {
        handler: "packages/api/src/monitoring/uptime.handler", timeout: "12 seconds", memory: "128 MB",
        logging: { retention: "2 weeks" }, retries: 0,
        transform: { role: { assumeRolePolicy: JSON.stringify({
          Version: "2012-10-17", Statement: [{ Effect: "Allow", Action: "sts:AssumeRole",
            Principal: { Service: "lambda.amazonaws.com" } }],
        }) } },
        environment: { MONITOR_TABLE: deliveryTable.name },
        permissions: [{ actions: ["dynamodb:GetItem", "dynamodb:UpdateItem"], resources: [deliveryTable.arn], conditions: [
          { test: "ForAllValues:StringEquals", variable: "dynamodb:LeadingKeys", values: ["probe:availability"] },
          { test: "Null", variable: "dynamodb:LeadingKeys", values: ["false"] },
        ] }],
      });
      const probeCron = new sst.aws.Cron("PublicAvailability", { schedule: "rate(5 minutes)", function: probe.arn,
        transform: { target: { retryPolicy: { maximumRetryAttempts: 0, maximumEventAgeInSeconds: 60 } } },
      });
      // A failed Lambda create can persist arn=null. Use its known physical
      // name; all().apply() retains dependencies and defers unknown inputs.
      const { monitorRelayAlarmActions } = await import('./infra/monitoring-relay-arn.mjs');
      const action = $util.all([caller.accountId, relay.name]).apply(([account, name]) =>
        monitorRelayAlarmActions(AWS_REGION, account, name));
      const metricAlarm = (code: keyof typeof alarmLabels, args: Omit<aws.cloudwatch.MetricAlarmArgs, "name" | "comparisonOperator" | "evaluationPeriods"> & Partial<Pick<aws.cloudwatch.MetricAlarmArgs, "comparisonOperator" | "evaluationPeriods">>) => {
        const alarmName = `waka-production-${code}`;
        const permission = new aws.lambda.Permission(`Monitor${code}Invoke`, {
          action: "lambda:InvokeFunction", function: relay.name,
          principal: "lambda.alarms.cloudwatch.amazonaws.com", sourceAccount: caller.accountId,
          sourceArn: caller.accountId.apply(account => `arn:aws:cloudwatch:${AWS_REGION}:${account}:alarm:${alarmName}`),
        });
        const alarm = new aws.cloudwatch.MetricAlarm(`Monitor${code}`, {
          comparisonOperator: "GreaterThanThreshold", threshold: 0, evaluationPeriods: 1,
          period: 300, statistic: "Sum", treatMissingData: "notBreaching",
          alarmActions: action, okActions: action, ...args, name: alarmName,
        }, { dependsOn: [relay.nodes.function, permission] });
        return alarm;
      };
      metricAlarm("Availability", { namespace: "AWS/Lambda", metricName: "Errors", dimensions: { FunctionName: probe.name }, evaluationPeriods: 2 });
      metricAlarm("ApplicationFault", { namespace: "WAKA/Operations", metricName: "Faults", dimensions: { Stage: "production" } });
      // Relay errors/throttles stay console-visible. Actioning them through
      // the relay itself would create an ALARM/OK feedback loop on outage.
      // Its retained failure queue is the single state-change alert boundary.
      // Production precise wakes make BackgroundJobRetryScheduled unreachable
      // in Lambda; the runtime audit requires that exact group/role binding.
      const monitoredFunctions = [api.name, backgroundWorker.name, principleRefresh.nodes.function.name, objectEventSubscriber.nodes.function.name];
      for (const [code, metricName] of [["LambdaErrors", "Errors"], ["LambdaThrottles", "Throttles"]] as const) {
        metricAlarm(code, { period: undefined, statistic: undefined,
          metricQueries: [
            ...monitoredFunctions.map((name, index) => ({ id: `m${index}`, returnData: false,
              metric: { namespace: "AWS/Lambda", metricName, dimensions: { FunctionName: name }, period: 300, stat: "Sum" } })),
            { id: "total", expression: "SUM(METRICS())", returnData: true },
          ],
        });
      }
      for (const [code, queue] of [["AttachmentDlq", objectEventDlq.nodes.queue], ["DeliveryDlq", deliveryDlq]] as const) {
        metricAlarm(code, { namespace: "AWS/SQS", metricName: "ApproximateNumberOfMessagesVisible", dimensions: { QueueName: queue.name }, statistic: "Maximum" });
      }
      // Missing data cannot page during bootstrap. The post-deploy initializer
      // arms this exact alarm only after a natural healthy invocation + OK.
      metricAlarm("ProbeMissing", { namespace: "AWS/Lambda", metricName: "Invocations", dimensions: { FunctionName: probe.name },
        threshold: 1, comparisonOperator: "LessThanThreshold", evaluationPeriods: 3, treatMissingData: "breaching", actionsEnabled: process.env.WAKA_MONITOR_HEARTBEAT_ARMED === "1" });
      metricAlarm("ScheduleDelivery", { period: undefined, statistic: undefined, metricQueries: [
        ...[dailyDrain.nodes.rule.name, principleRefresh.nodes.rule.name].map((name,index) => ({id:`s${index}`,returnData:false,metric:{namespace:"AWS/Events",metricName:"FailedInvocations",dimensions:{RuleName:name},period:300,stat:"Sum"}})),
        {id:"total",expression:"SUM(METRICS())",returnData:true},
      ] });
      monitoringOutputs = { monitorJobAlertFunctionName: jobAlert.name, monitorRelayFunctionName: relay.name, monitorProbeFunctionName: probe.name,
        monitorDeliveryTable: deliveryTable.name, monitorDeliveryDlqUrl: deliveryDlq.url, monitorProbeRuleName: probeCron.nodes.rule.name,
        monitorPrincipleFunctionName: principleRefresh.nodes.function.name, monitorAttachmentDlqName: objectEventDlq.nodes.queue.name,
        monitorDailyRuleName: dailyDrain.nodes.rule.name, monitorPrincipleRuleName: principleRefresh.nodes.rule.name,
        monitorWakeGroup: jobWakeGroup.name, monitorWakeRole: jobWakeRole.arn };

      // Account-wide billing notice, separate from the eight operational alarms.
      const { AWS_BUDGET_NAME, budgetCostTypes } = await import('./packages/api/src/monitoring/budget-protocol');
      const budgetTopic = new aws.sns.Topic("BudgetAlertTopic", {});
      const budgetArn = caller.accountId.apply(account => `arn:aws:budgets::${account}:budget/${AWS_BUDGET_NAME}`);
      const budgetTopicPolicy = new aws.sns.TopicPolicy("BudgetAlertPublishPolicy", {
        arn: budgetTopic.arn,
        policy: $util.all([budgetTopic.arn, caller.accountId, budgetArn]).apply(([topic, account, source]) => JSON.stringify({
          Version: "2012-10-17", Statement: [{ Effect: "Allow", Principal: { Service: "budgets.amazonaws.com" },
            Action: "sns:Publish", Resource: topic,
            Condition: { StringEquals: { "aws:SourceAccount": account }, ArnEquals: { "aws:SourceArn": source } } }],
        })),
      });
      const budgetAlert = new sst.aws.Function("BudgetAlert", {
        handler: "packages/api/src/monitoring/budget-alert.handler", timeout: "20 seconds", memory: "128 MB",
        logging: { retention: "2 weeks" }, retries: 2, link: [discord],
        environment: { WAKA_STAGE: "production", BUDGET_ACCOUNT: caller.accountId, BUDGET_TOPIC_ARN: budgetTopic.arn,
          MONITOR_TABLE: deliveryTable.name, WAKA_DISCORD_WEBHOOK_URL: discord.value },
        permissions: [
          { actions: ["dynamodb:PutItem", "dynamodb:GetItem", "dynamodb:UpdateItem"], resources: [deliveryTable.arn], conditions: [
            { test: "ForAllValues:StringLike", variable: "dynamodb:LeadingKeys", values: ["budget:*"] },
            { test: "Null", variable: "dynamodb:LeadingKeys", values: ["false"] },
          ] },
          { actions: ["sqs:SendMessage"], resources: [deliveryDlq.arn] },
        ],
        transform: { role: { assumeRolePolicy: JSON.stringify({ Version: "2012-10-17", Statement: [
          { Effect: "Allow", Action: "sts:AssumeRole", Principal: { Service: "lambda.amazonaws.com" } },
        ] }) }, eventInvokeConfig: { maximumEventAgeInSeconds: 3600,
          destinationConfig: { onFailure: { destination: deliveryDlq.arn } } } },
      });
      const budgetTargetArn = $util.all([caller.accountId, budgetAlert.name]).apply(([account, name]) => {
        if (!/^\d{12}$/.test(account) || !/^waka-production-BudgetAlertFunction-[a-z0-9]+$/.test(name)) throw new Error("budget_function_identity_invalid");
        return `arn:aws:lambda:${AWS_REGION}:${account}:function:${name}`;
      });
      const budgetInvoke = new aws.lambda.Permission("BudgetAlertSnsInvoke", {
        action: "lambda:InvokeFunction", function: budgetAlert.name, principal: "sns.amazonaws.com",
        sourceAccount: caller.accountId, sourceArn: budgetTopic.arn,
      });
      const budgetSubscription = new aws.sns.TopicSubscription("BudgetAlertSubscription", {
        topic: budgetTopic.arn, protocol: "lambda", endpoint: budgetTargetArn,
      }, { dependsOn: [budgetAlert.nodes.function, budgetInvoke] });
      const readyBudgetTopic = $util.all([budgetSubscription.arn, budgetTopic.arn]).apply(([subscription, topic]) => {
        if (typeof subscription !== "string" || !subscription.startsWith(topic + ":") ||
          !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(subscription.slice(topic.length + 1))) throw new Error("budget_subscription_unconfirmed");
        return topic;
      });
      const budgetAsync = budgetAlert.nodes.eventInvokeConfig;
      if (!budgetAsync) throw new Error("budget_async_config_missing");
      // Budgets is global; SNS/Lambda stay in the existing us-west-2 stack.
      const budgetProvider = new aws.Provider("BudgetGlobalProvider", { region: "us-east-1" });
      const accountBudget = new aws.budgets.Budget("AwsAccountMonthlyFive", {
        accountId: caller.accountId, name: AWS_BUDGET_NAME, budgetType: "COST",
        limitAmount: "5.00", limitUnit: "USD", timeUnit: "MONTHLY", costFilters: [], costTypes: budgetCostTypes,
        notifications: [{ comparisonOperator: "GREATER_THAN", notificationType: "ACTUAL", threshold: 100,
          thresholdType: "PERCENTAGE", subscriberSnsTopicArns: [readyBudgetTopic] }],
        // Omitted start/end: current monthly period, recurring, no chosen expiry.
      }, { provider: budgetProvider, retainOnDelete: true,
        dependsOn: [budgetTopicPolicy, budgetInvoke, budgetSubscription, budgetAlert.nodes.function, budgetAsync] });
      monitoringOutputs = { ...monitoringOutputs, awsBudgetName: accountBudget.name,
        budgetAlertFunctionName: budgetAlert.name, budgetAlertTopicArn: budgetTopic.arn,
        budgetAlertSubscriptionArn: budgetSubscription.arn };
    }

    // -----------------------------------------------------------------------
    // Frontend (Vite + React)
    // -----------------------------------------------------------------------

    const web = new sst.aws.StaticSite("Web", {
      path: "packages/web",
      // The share worker's file is never held at the edge (infra/share-in.mjs).
      assets: { fileOptions: [...WEB_FILE_OPTIONS] },
      ...(router
        ? {
            router: {
              instance: router,
            },
          }
        : {}),
      build: {
        command: "pnpm build",
        output: "dist",
      },
      environment: {
        // Vite inlines anything prefixed VITE_ at build time. We expose only
        // the API URL — never any secret — so the SPA can talk to the
        // Function URL without hard-coding a value.
        VITE_API_URL: publicDomain ? "" : api.url,
        // The film of a season, and the page that tries it on a phone: on dev only. Said as "0" and not left out, because
        // the build also sees the workflow's own variables, and what is said here wins over them.
        VITE_SEASON_FILM: isDevelopmentDomain ? "1" : "0",
        VITE_FILM_TRY: isDevelopmentDomain ? "1" : "0",
        // WAKA's secret before a first save, and the address it is tried at (`/secret/try`): on dev only.
        VITE_WAKA_SECRET: isDevelopmentDomain ? "1" : "0",
        // Their card, handed to somebody they just met: on dev only.
        VITE_WAKA_CARD: isDevelopmentDomain ? "1" : "0",
        // Public project token only. Disabled until both approved settings exist.
        ...($app.stage === "production" ? {
          VITE_POSTHOG_PROJECT_TOKEN: process.env.VITE_POSTHOG_PROJECT_TOKEN ?? "",
          VITE_POSTHOG_HOST: process.env.VITE_POSTHOG_HOST ?? "",
        } : {}),
      },
      dev: {
        command: "pnpm --filter @waka/web dev",
      },
    });

    return {
      ...monitoringOutputs,
      // Existing output name is now available in dev for the keyless audit too.
      monitorCleanupFunctionName: objectEventSubscriber.nodes.function.name,
      apiFunctionName: api.name,
      backgroundWorkerFunctionName: backgroundWorker.name,
      principleRefreshFunctionName: principleRefresh.nodes.function.name,
      apiUrl: publicApiUrl ? `${publicApiUrl}/api` : api.url,
      webUrl: web.url,
      attachmentsBucket: attachmentsBucket.name,
      vaultBucket: vaultBucket.name,
    };
  },
});
