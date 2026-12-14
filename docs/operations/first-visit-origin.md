# First visit on a deployed stage: lock the API origin first

The first visit (`WAKA_FIRST_VISIT=1`, `packages/api/src/lib/first-visit.ts`)
makes guest accounts, and it bounds them per caller. Counting per caller needs
to know which caller sent a request, and on a deployed stage that needs a
trusted proxy hop count (`WAKA_TRUSTED_PROXY_HOPS`).

**Today the first visit stays off on every deployed stage**, and the hop count
is refused everywhere it could be set:

- `scripts/stage-env-policy.mjs` (`validateStageOptions`) refuses it on every
  deployed stage.
- `scripts/runtime-config-policy.mjs` refuses a declared hop count on a
  deployed stage.
- `scripts/production-release-audit.mjs` fails when production carries it
  (`checks.proxyHopsUnset`).
- `sst.config.ts` never forwards it to a function.
- With the flag on and no attested hop count, the API logs one warning at
  startup and makes no guests (`firstVisitDeploymentProblem`). Signing in and
  keeping never depend on it.

## Why

The API's Lambda Function URL is publicly reachable. A caller who goes around
CloudFront can write any `X-Forwarded-For` header, so a hop count would trust
a value anyone can choose: one caller could spread over a thousand source keys,
or spend somebody else's.

## The prerequisite, in order

1. Give the API Function URL `AWS_IAM` auth.
2. Put CloudFront Origin Access Control (OAC) for Lambda in front of it, so
   the Router signs its origin requests.
3. Restrict the function's resource policy so `lambda:InvokeFunctionUrl` is
   allowed only for that CloudFront distribution (an `aws:SourceArn`
   condition). Confirm that a direct request to the Function URL is refused.
4. In the same reviewed change: lift the refusal in `stage-env-policy.mjs`,
   `runtime-config-policy.mjs` and the release audit; forward
   `WAKA_TRUSTED_PROXY_HOPS` from the stage environment in `sst.config.ts`;
   set it to `1` (CloudFront is the one hop) on that stage.
5. Only then set `WAKA_FIRST_VISIT=1` (and build the web with
   `VITE_FIRST_VISIT=1`) for that stage.
