# Sign in with Apple: what to set up in Apple Developer

The iOS app offers Continue with Google, so App Review guideline 4.8 asks for an
equivalent way in. Sign in with Apple is built as Google's peer everywhere
Google appears: the door, the first visit's keep and ways back in, and the iOS
app (Apple's own sheet). Android keeps Google only and draws no Apple button.

Until the steps below are done and `WAKA_APPLE_CLIENT_IDS` is set for a stage,
Apple stays off there: the button is hidden and every `/api/auth/apple/*`
route answers 404, the way an unconfigured stage should.

Code: `packages/api/src/lib/apple-sign-in.ts` (token checks, nonces, config),
`packages/api/src/lib/provider-account.ts` (which account, shared with Google), `packages/api/src/routes/auth-apple.ts`
(routes), `packages/web/src/components/AppleSignIn.tsx`,
`packages/web/src/lib/platform/apple-sign-in.ts`,
`packages/mobile/ios/App/App/AppleSignInPlugin.swift`.

## 0. The order, on the live site

Each step needs the one before it.

1. Set `WAKA_APPLE_CLIENT_IDS_PRODUCTION` to **`im.waka.app` alone** and release. The
   notice address below then answers. With no Services ID in the list the site draws no
   Apple button, so nobody meets one that fails.
2. Section 1: the App ID, with Sign in with Apple on.
3. The notice address on that App ID (section 2, "Where Apple tells us things"). A
   developer in Korea can neither register nor change a Services ID without it.
4. Section 2: the Services ID.
5. Set the variable to **`im.waka.web,im.waka.app`** and release again. Now the button
   appears on the site.
6. Section 5: check it.

**No iPhone build before the line below says `"native":true` on waka.im.** In the iPhone
app Google is shown only beside Apple, so without it that app has a door with email only.

**Once an iPhone app is out, never empty the variable.** People who have only Google would
lose their way into it.

**Never put the Services ID in the variable before it exists at Apple:** the button would
be there and fail. Whether Apple tries the address when it is saved is not in its
[help](https://developer.apple.com/help/account/identifiers/enable-app-capabilities/) and
has not been tried; in this order it does not matter.

To see step 1 has worked: `GET https://waka.im/api/auth/apple/config` answers
`{"web":false,"native":true}`.

## 1. App IDs: turn on the capability

In [Certificates, Identifiers & Profiles](https://developer.apple.com/account/resources/identifiers/list),
for each app identifier:

| App ID | Stage |
| --- | --- |
| `im.waka.app` | production |
| `im.waka.app.dev` | development |

1. Open the identifier, tick **Sign in with Apple**, and press **Edit** next to it.
2. For `im.waka.app` choose **Enable as a primary App ID**.
3. For `im.waka.app.dev` choose **Group with an existing primary App ID** and
   pick `im.waka.app`.
4. Save. Xcode's automatic signing then picks up the capability; if profiles
   are managed by hand, regenerate the provisioning profiles for both IDs.

Grouping matters: Apple gives a person the same identifier (`sub`) across every
App ID and Services ID in one group. Without it, the same person signing in on
the web and in the app would get two different WAKA accounts.

The entitlement `com.apple.developer.applesignin = [Default]` is already in
`packages/mobile/ios/App/App/App.entitlements`.

## 2. Services ID: the web way

1. Identifiers, **+**, **Services IDs**. Description `WAKA web`, identifier
   `im.waka.web` (any reverse DNS name not used by an App ID works; this doc
   assumes `im.waka.web`).
2. Tick **Sign in with Apple**, press **Configure**:
   - **Primary App ID**: `im.waka.app`.
   - **Domains and Subdomains**: `waka.im`, `dev.waka.im`
   - **Return URLs** (exactly, https, no trailing slash):
     - `https://waka.im/api/auth/apple/callback`
     - `https://dev.waka.im/api/auth/apple/callback`
3. Save, then Continue and Register.

Apple refuses `localhost` and plain http return URLs, so the web way cannot be
tried on a local stack; the tests cover it with a local signing key instead.

### Where Apple tells us things: before the Services ID

A developer in Korea has to give this address to register or change a Services ID
([Apple, since January 1, 2026](https://developer.apple.com/news/?id=j9zukcr6)).
On `im.waka.app` (the primary App ID, for the whole group): Sign in with Apple,
**Configure**, Server-to-Server Notification Endpoint:

`https://waka.im/api/auth/apple/notifications`

It answers 404 until `WAKA_APPLE_CLIENT_IDS` is set there; the app's id alone is enough (section 0). There is one address for the
group, so people of the development stage are not heard about.

| Apple says | WAKA does |
| --- | --- |
| consent withdrawn (`consent-revoked`) | signs out every device that was signed in before that moment |
| Apple Account deleted (`account-deleted`) | the same |
| relay mail switched off or on | nothing: WAKA sends no mail |

This ends sessions only: agent keys and keeper keys that person made go on working until
they are taken away.

**Nothing saved is erased, and the account stays.** Apple's
[page on these notices](https://developer.apple.com/documentation/signinwithapple/processing-changes-for-sign-in-with-apple-accounts)
asks that our records follow the change. [TN3194](https://developer.apple.com/documentation/technotes/tn3194-handling-account-deletions-and-revoking-tokens-for-sign-in-with-apple)
is about people who ask to be deleted, and there the data goes with the account; that is
Settings, Delete account. Somebody who deleted their Apple Account and has no other way in
can then no longer reach WAKA: they write to us, and we erase it by hand.

## 3. A key: not needed

No Sign in with Apple private key is used. The web reads the identity token
that Apple posts back and checks its signature against Apple's published keys;
it never exchanges the authorization code. The app sends only its identity
token. So there is no client secret to make, no team id or key id to set, and
nothing to rotate.

## 4. Environment values per stage

One deploy variable, not a secret (these ids are public): a comma list of the
web's Services ID and the stage's app bundle id. At most one entry may be a
non app id (the Services ID); without one the web way is off (section 0, step 1).

| Stage | GitHub variable | Value |
| --- | --- | --- |
| production | `WAKA_APPLE_CLIENT_IDS_PRODUCTION` | `im.waka.web,im.waka.app` |
| development | `WAKA_APPLE_CLIENT_IDS_DEVELOPMENT` | `im.waka.web,im.waka.app.dev` |

The deploy workflows pass it to `sst.config.ts` as `WAKA_APPLE_CLIENT_IDS`,
which sets it on the API function only when it is present.
`scripts/stage-env-policy.mjs` checks its shape before a deploy. For a manual
deploy, export `WAKA_APPLE_CLIENT_IDS` with the same value before `sst deploy`.

To turn Apple off on a stage, unset the variable and redeploy. Not on the live site once an
iPhone app is out (section 0): Google would go from that app with it.

## 5. Check it

- `GET https://<stage>/api/auth/apple/config` answers `{"web":true,"native":true}`.
- The door shows **Continue with Apple** above Google; it opens Apple's page,
  and after agreeing you land signed in.
- In the iOS app (a device or simulator signed in to an Apple ID), the button
  opens Apple's sheet and signs in without leaving the app.
- Settings, Apple ID, Sign in with Apple lists WAKA.

## What the server checks and keeps

- Every identity token: RS256 signature against
  `https://appleid.apple.com/auth/keys` (cached an hour), issuer
  `https://appleid.apple.com`, audience (the Services ID on the web, the app's
  bundle id in the app), expiry, and a nonce. The nonce is stateless: signed
  by the server (flow, ten minute expiry, and on the web the round trip's
  state), so handing one out writes nothing. Apple signs its SHA-256 into the
  token; only then is its hash written to `apple_used_nonces`, uniquely, so a
  token works once. The daily sweep deletes rows past their expiry.
- An account is found by `accounts.apple_sub` only. Apple sends the name once
  and may send no address on a later sign in.
- An address links an existing account only when Apple marks it verified and
  it is not a private relay (`@privaterelay.appleid.com`). An account
  whose password nobody proved is asked for it once before anything changes
  (`/login/password`; the app gets `password_first` and a waiting token), as
  with Google; without it, linking drops the password and everything it
  minted (`applyReproof`). A relay address never links.
- A new account takes the address Apple proved (relay included), or a
  placeholder nobody can receive at when there is none, or when a relay
  address is already held by another account (never linked, never refused;
  decided by the insert itself, which retries once at the placeholder). A
  first visit kept with such a relay address keeps at a placeholder too.
- Neither Apple nor Google ever signs in to, or links onto, an unkept first
  visit (a guest account).
- If Apple's keys cannot be fetched, the person is told Apple is not
  answering and to try again in a minute, never that their sign in was bad.
- Password signup and keeping a first visit by password refuse a relay
  address, and say to use Continue with Apple for it.

## Account deletion and token revocation

Deleting an account in the app works for Apple accounts as for every other:
the account row, and with it `apple_sub`, is erased.

**No Apple refresh or access token is ever stored**, so there is nothing to
revoke at Apple on erasure. What that means for the person: WAKA still appears
under their Apple ID's "Sign in with Apple" list until they remove it there,
and if they sign in with Apple again, Apple gives the same identifier and WAKA
makes a fresh, empty account (Apple will not resend the name).

Apple's account deletion guidance asks apps that offer Sign in with Apple to
revoke tokens through the REST API when an account is deleted. With no token
held, there is no call to make; if App Review asks for it, the path is:

1. make a Sign in with Apple key (Keys, **+**, tick Sign in with Apple, primary
   App ID `im.waka.app`), and keep the `.p8` file, its key id and the team id;
2. store them as SST secrets, and at sign in exchange the authorization code
   for a refresh token (client secret: an ES256 JWT signed with that key);
3. keep the refresh token encrypted on the account, and on erasure call
   `https://appleid.apple.com/auth/revoke` before the row is deleted.

That is a deliberate trade not taken today: it adds a long lived Apple
credential per person to a database whose rule is to hold as little as it can.

## Optional, later

If WAKA ever emails people, register the sending domain under **Sign in with
Apple for Email Communication** (Services, Configure), or mail to relay
addresses will not arrive.
