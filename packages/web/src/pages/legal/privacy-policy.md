# Privacy Policy

WAKA operates a personal memory service. This policy explains how we handle information when you create an account, save or share something, connect an external AI tool, or use WAKA’s AI features. For privacy questions or requests, email [team@waka.im](mailto:team@waka.im).

## Information we handle

- Account and profile information. This includes your email address, profile details you choose to provide, authentication information, and your recorded confirmation at sign-up that you are 18 or older and agreed to our Terms and Privacy Policy (including version and timestamp). If you sign in with Google, we receive information such as your Google account identifier and verified email address. If you sign in with Apple, we receive your Apple account identifier, the email address Apple shares with us (which can be a private relay address Apple creates for you), and, the first time only, the name you choose to share. We do not store Apple tokens.
- Things you save and write. This includes notes, links, text retrieved from links you save, photos (the app strips EXIF location and camera metadata before upload), files, voice recordings, chats, and feedback. We generate related material such as transcripts, summaries, statements, principles, and numerical representations (embeddings) that help WAKA search and reflect on what you saved.
- Connected AI tools and keys. When you connect an external AI app through OAuth 2.1 / MCP or create a personal API key, we store the connection details, the permission scope you approved (read-only or read-and-save), and an activity log of what connected tools read from your profile.
- Technical, security, and local device information. This includes session information, sign-up and sign-in attempts, and operational records needed to keep WAKA reliable and protect accounts. To prevent data loss, your browser or device may also store unsent drafts and voice dictation recovery recordings locally (such as in IndexedDB) scoped to your account until they are transcribed, saved, discarded, or cleared.

## How WAKA uses information

We use information to provide the features you use, including sign-in, storage, voice transcription, search, conversations, and generative AI readings, principles, and suggestions. AI-generated material is shown as WAKA’s output and is not used to make legally binding automated decisions without your review. We also use information to answer support requests, protect the service, diagnose problems, enforce usage limits, and meet legal obligations.

WAKA does not use your saved material, voice recordings, photos, or chats to train AI models. When routing requests through OpenRouter, WAKA sends `data_collection: deny` by default and uses API endpoints configured against model training.

Sharing controls determine what other WAKA users can see. What you save is private by default. If you enable a public profile, it can show your chosen profile details and, if separately enabled, selected material WAKA prepared from your memory. In a cohort or group, other members only see saves you explicitly place in that group (never automatically) with your name, while your private supporting notes stay private. Group reads are recorded in an anonymized daily read ledger included in your profile export. Organizers may also upload talk recordings or transcripts for a group. People may keep copies of what you publish or share.

## Service providers and cross-border processing

- Amazon Web Services (United States; CloudFront global edge): hosts the application, stores encrypted files in a private S3 bucket (`us-west-2`), and keeps operational logs without saved text for 30 days.
- Neon (United States, `us-east-1`): stores the PostgreSQL database over encrypted TLS connections, with a 24-hour point-in-time recovery window.
- OpenAI (United States) and Anthropic (United States, when enabled): process text, images, readings, and chats for AI features. WAKA sends `store: false` on OpenAI API requests; providers may retain abuse-monitoring logs for up to 30 days under their API terms.
- OpenRouter and Google Gemini (United States and Google processing regions): process voice dictation and audio recordings (`google/gemini-3.5-transcribe`), embeddings, and HEIC or GIF image descriptions routed to Google AI Studio with `data_collection: deny` by default.
- Google and Apple (United States): authenticate people who choose Google sign-in or Sign in with Apple.
- Cloudflare Turnstile (United States and global edge): verifies sign-up attempts against automated abuse when enabled, processing browser signals and IP address only during verification.
- PostHog (United States): collects limited production website screen-view and error-category telemetry using a random identifier kept in browser memory, with session recording disabled and no IP address or saved content.
- Tiro (South Korea): provides read-only organizer import of talk transcripts when connected by an organizer. Your personal saved items are never sent to Tiro.

Information sent to service providers is transmitted over encrypted HTTPS/TLS connections as you use each feature. You can avoid optional features (such as voice dictation or connected AI tools), decline to create an account, or delete your account in Settings. Because WAKA’s core hosting and AI infrastructure operate in the United States, refusing all cross-border processing means WAKA cannot provide the service. Information can also be disclosed where required by law or to protect people, accounts, and the service.

## Cookies and on-device storage

WAKA uses cookies (`HttpOnly`, `Secure`, `SameSite=Lax`) and similar browser storage to keep you signed in, complete authentication, and keep the website working. Local storage and IndexedDB recovery storage (including unsent drafts and `waka-dictation-clips` voice recordings) stay scoped to your account on your device and are cleared when you sign out or delete your account. You can manage cookies and storage in your browser; disabling authentication cookies can prevent sign-in.

## Retention, deletion, and destruction

- Active account and memory: kept while your account remains active until you edit or delete items, or delete your account in Settings.
- Deleted saves: held on the deleted shelf for 30 days so you can restore them, then permanently purged (including S3 attachment versions) by automated daily cleanup.
- Organizer talk audio and full transcripts: automatically deleted after 7 days (quotes already saved to an item stay until that item is deleted).
- Operational and recovery copies: Neon database recovery history lasts 24 hours, S3 non-current object versions expire after about 1 day, AWS CloudWatch operational logs last 30 days, and AI provider safety/abuse logs follow each provider’s retention schedule (up to 30 days).

Electronic records are permanently destroyed through cascading database deletion and storage-object version purging so they cannot be restored from the active service. Account deletion removes your account, private memory, OAuth connections, personal keys, and attachments from the active service. Settled group records can remain with your attribution removed. Copies you shared with others or sent to a connected AI app remain under those recipients’ policies. Limited sign-up, security, and legal records can be kept separately from your memory.

## Your choices, security, and privacy rights

You can edit or delete saved items, disconnect external AI apps, revoke API keys, and delete your account in Settings. A signed-in human account can download a JSON export of its owned profile, including saved material, attachment metadata, consent records, and tool or cohort read history. We protect data with TLS encryption in transit, password hashing, revocable sessions, private encrypted object storage with short-lived signed links, and per-profile access controls. For file copies, account details beyond the export, or help with export or sharing, contact us.

Depending on where you live, you may have rights to request access, correction, deletion, or limits on how we process your information. Email [team@waka.im](mailto:team@waka.im). We may request information to verify your account before giving access or making changes. If you believe we mishandled your information, you may contact the privacy authority that serves your location (such as the Personal Information Protection Commission or KISA in South Korea).

## Eligibility and updates

WAKA is intended for adults aged 18 or older and is not directed to children under 14 or anyone under 18. Contact us if you believe someone under 18 provided personal information through WAKA. We’ll update the effective date if this policy changes and provide any notice required by law.
