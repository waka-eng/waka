# Privacy Policy

WAKA operates the personal memory service at `waka.im`. This policy explains how we handle information when you create an account, save or share something, connect an external AI tool, or use WAKA’s AI features. Privacy Officer / Privacy Contact: WAKA Privacy Team ([team@waka.im](mailto:team@waka.im)).

## Information we handle

- Account and profile information. This includes your email address, profile details you choose to provide, authentication information, and your recorded confirmation at sign-up that you are 18 or older and agreed to our Terms, Privacy Policy, and AI processing (including version and timestamp). If you start as an unkept first-visit guest, we create a temporary placeholder account that expires after 7 days unless you convert it. If you sign in with Google, we receive your Google account identifier and verified email address. If you sign in with Apple, we receive your Apple account identifier, the email address Apple shares with us (which can be a private relay address), and, the first time only, the name you choose to share. We do not store Apple tokens.
- Things you save and write. This includes notes, links, text retrieved from links you save, photos (the app strips EXIF location and camera metadata before upload), files, voice recordings, chats, and feedback. We generate related material such as transcripts, summaries, statements, principles, and numerical representations (embeddings) that help WAKA search and reflect on what you saved.
- Connected AI tools and keys. When you connect an external AI app through OAuth 2.1 / MCP or create a personal API key, we store the connection details, the permission scope you approved (read-only or read-and-save), and an activity log of what connected tools read from your profile.
- Technical, security, and local device information. This includes session information, sign-up and sign-in attempts, and operational records needed to keep WAKA reliable and protect accounts. To prevent data loss, your browser or device may also store unsent drafts and voice dictation recovery recordings locally (such as in IndexedDB) scoped to your account until they are transcribed, saved, discarded, or cleared.

Sensitive personal information: WAKA does not intentionally collect sensitive personal information (such as health, political views, religious or philosophical beliefs, sexual orientation, trade-union membership, ethnicity, biometrics, or criminal records) and instructs its AI models not to infer or state such traits as facts about you. Please avoid saving sensitive personal information that you do not want processed to provide the service.

## How WAKA uses information

We use information to provide the features you use, including sign-in, storage, voice transcription, search, conversations, and generative AI readings, principles, and suggestions. Core reflection, search, transcription, and chat features run on generative AI; AI-generated material is labeled as WAKA’s output, can be edited, rejected, or deleted at any time, and is not used to make legally binding automated decisions without your review. We also use information to answer support requests, protect the service, diagnose problems, enforce usage limits, and meet legal obligations.

WAKA does not use your saved material, voice recordings, photos, or chats to train AI models. When routing requests through OpenRouter, WAKA sends `data_collection: deny` by default and uses API endpoints configured against model training.

Sharing controls determine what other WAKA users can see. What you save is private by default. If you enable a public profile, it can show your chosen profile details and, if separately enabled, selected material WAKA prepared from your memory. In a cohort or group, other members only see saves you explicitly place in that group (never automatically) with your name, while your private supporting notes stay private. Group reads are recorded in an anonymized daily read ledger included in your profile export. Organizers may also share curated lists and upload talk recordings or transcripts for a group. People may keep copies of what you publish or share.

## Service providers and cross-border processing

To provide and store the service (entrusted processing and cross-border storage necessary to perform the service contract, including under Korean PIPA Art. 28-8(1)(3)), WAKA transmits relevant information over encrypted HTTPS/TLS connections at the time you use each feature to the service providers below:

- Amazon Web Services (United States, `us-west-2`; CloudFront global edge): hosts the application, stores encrypted files in a private S3 bucket, and keeps operational logs without saved text; active files are kept until deleted, S3 non-current versions expire after about 1 day, and CloudWatch logs expire after 30 days ([AWS Privacy](https://aws.amazon.com/privacy/)).
- Neon (United States, `us-east-1`): stores the PostgreSQL database over encrypted TLS connections; active records are kept until deleted, and point-in-time recovery history lasts 24 hours ([Neon Privacy](https://neon.com/privacy-policy)).
- OpenAI (United States) and Anthropic (United States, when enabled): process text, images, readings, and chats for AI features with model training off (`store: false` on OpenAI API requests); safety and abuse-monitoring logs may be retained up to 30 days under each provider’s API terms ([OpenAI Privacy](https://openai.com/policies/privacy-policy), [Anthropic Privacy](https://www.anthropic.com/legal/privacy)).
- OpenRouter and Google Gemini (United States and Google processing regions): process voice dictation and audio recordings (`google/gemini-3.5-transcribe`), embeddings, and HEIC or GIF image descriptions routed to Google AI Studio with `data_collection: deny` by default and no model training; transient API safety logs follow each provider’s retention schedule (up to 30 days) ([OpenRouter Privacy](https://openrouter.ai/privacy), [Google Gemini Terms](https://ai.google.dev/gemini-api/terms)).
- Google and Apple (United States): authenticate people who choose Google sign-in or Sign in with Apple; sign-in records follow each provider’s policies ([Google Privacy](https://policies.google.com/privacy), [Apple Privacy](https://www.apple.com/legal/privacy/)).
- Cloudflare Turnstile (United States and global edge): verifies sign-up attempts against automated abuse when enabled, processing browser signals and IP address only during verification ([Cloudflare Privacy](https://www.cloudflare.com/privacypolicy/)).
- PostHog (United States or European Union, production web only — disabled in mobile app builds): collects limited screen-view and error-category telemetry using a random identifier kept in browser memory, with session recording disabled and no IP address or saved content; aggregate telemetry is retained per project settings ([PostHog Privacy](https://posthog.com/privacy)).
- Tiro (South Korea): provides read-only organizer import of talk transcripts when connected by an organizer; your personal saved items are never sent to Tiro, and imported full transcripts are deleted after 7 days ([Tiro](https://tiro.ooo)).

You can avoid optional features (such as voice dictation or connected AI tools), decline to create an account, or delete your account in Settings. Because WAKA’s core hosting and AI infrastructure operate in the United States, refusing all cross-border processing means WAKA cannot provide the service. Information can also be disclosed where required by law or to protect people, accounts, and the service.

## Cookies and on-device storage

WAKA uses cookies (`HttpOnly`, `Secure`, `SameSite=Lax`) and similar browser storage to keep you signed in, complete authentication, and keep the website working. Unsent drafts and `waka-dictation-clips` voice recordings stay scoped to your account on your device and are cleared when you sign out or delete your account; already-submitted offline saves and queued recordings stay scoped to your account until synced or until your account is deleted. You can manage cookies and storage in your browser; disabling authentication cookies can prevent sign-in.

## Retention, deletion, and destruction

- Active account and memory: kept while your account remains active until you edit or delete items, or delete your account in Settings.
- Unkept first-visit guest accounts: automatically and permanently deleted after 7 days if you do not convert to a regular account.
- Deleted saves: held on the deleted shelf for 30 days so you can restore them, then permanently purged (including S3 attachment versions) by automated daily cleanup.
- Organizer talk audio and full transcripts: automatically deleted after 7 days (quotes already saved to an item stay until that item is deleted).
- Operational and recovery copies: Neon database recovery history lasts 24 hours, S3 non-current object versions expire after about 1 day, AWS CloudWatch operational logs last 30 days, and AI provider safety/abuse logs follow each provider’s retention schedule (up to 30 days).

Electronic records are permanently destroyed through cascading database deletion and storage-object version purging so they cannot be restored from the active service. Account deletion removes your account, private memory, OAuth connections, personal keys, and attachments from the active service. Settled group records can remain with your attribution removed. Copies you shared with others or sent to a connected AI app remain under those recipients’ policies. Limited sign-up, security, and legal records can be kept separately from your memory.

## Your choices, security, and privacy rights

You can edit or delete saved items, disconnect external AI apps, revoke API keys, and delete your account in Settings. A signed-in human account can download a JSON export of its owned profile, including saved material, attachment metadata, consent records, and tool or cohort read history. We protect data with TLS encryption in transit, password hashing, revocable sessions, private encrypted object storage with short-lived signed links, and per-profile access controls. For file copies, account details beyond the export, or help with export or sharing, contact us.

Depending on where you live, you may have rights to request access, correction, deletion, or limits on how we process your information. Email [team@waka.im](mailto:team@waka.im). For password-only accounts whose email address has not been verified by an identity provider, please use the in-app controls while signed in so we can confirm account ownership. If you believe we mishandled your information, you may contact the privacy authority that serves your location, including these agencies in South Korea:

- Personal Information Infringement Report Center (KISA): `118` ([privacy.kisa.or.kr](https://privacy.kisa.or.kr))
- Personal Information Dispute Mediation Committee: `1833-6972` ([kopico.go.kr](https://www.kopico.go.kr))
- Supreme Prosecutors’ Office Cyber Investigation: `1301` ([spo.go.kr](https://www.spo.go.kr))
- National Police Agency Cyber Bureau: `182` ([ecrm.police.go.kr](https://ecrm.police.go.kr))

## Eligibility and updates

WAKA is intended for people aged 18 or older and is not directed to children under 14 or anyone under 18 (see our [Terms of Service](/legal/terms) regarding legal-guardian consent where local law treats age 18 as a minor). Contact us if you believe someone under 18 provided personal information through WAKA. We’ll update the effective date if this policy changes and provide any notice required by law.
