# Switching hosted generation to Claude

## What the owner does

Enter your Anthropic API key after `ANTHROPIC_API_KEY=` in the private `.env` at the root of your WAKA checkout. On a fresh clone, create this ignored file with mode 0600 and the single line `ANTHROPIC_API_KEY=`. Then tell the operator to switch to Claude. Adding the key alone leaves OpenAI active.

Git ignores `.env`. A push carries the adapter, workflows and blank example. The operator reads the key from the primary checkout even when running the release commands from a linked worktree. Development uses the repository Actions secret `ANTHROPIC_API_KEY_DEVELOPMENT`; production uses `ANTHROPIC_API_KEY_PRODUCTION` in the GitHub `production` environment. Each deployment provisions its own SST secret through stdin. The owner only fills in the project-root file.

## How the operator switches

1. Release the provider-ready code and deployment workflows to both target branches using the usual checked releases. On production, preserve its existing OpenAI secret mapping and stage-specific settings. Verify the deployed privacy notice includes the conditional Anthropic disclosure. Allow any active deployment to finish.
2. From the release checkout with an authenticated GitHub CLI, run `node scripts/configure-hosted-generation.mjs development anthropic`. This writes the key through stdin to the development Actions secret and selects Claude for the next dev deployment. Run `gh workflow run deploy-dev.yml --repo waka-eng/waka --ref dev`. Verify the new dev run and make one authorized synthetic app request to confirm the account can actually use the model and return a valid result. Keep that request within the approved test budget.
3. After dev passes, run `node scripts/configure-hosted-generation.mjs production anthropic`, then `gh workflow run deploy.yml --repo waka-eng/waka --ref main`. Production uses its GitHub environment and its own SST secret. Verify the automatic runtime audits for the API, worker and scheduled Principle refresh, then verify a synthetic generation result. A configuration audit only verifies bindings.
4. To switch a stage back, run the same configuration command for that stage with `openai` and redeploy it. The original OpenAI Actions secret supplies the key. Each stage changes only when deployed. If a deployment fails after the variable is set, fix and redeploy, or restore the previous variable before the next release.

The hosted default is OpenAI. The Claude profile uses three direct Anthropic Messages tiers with ephemeral system-prompt caching and adaptive thinking: Opus 5.6 (`claude-opus-5-6`, medium effort) for Top of Mind synthesis and hunches; Sonnet 5.6 (`claude-sonnet-5-6`, low effort) for Top of Mind publication review, candidate judging, and Principle distillation/grounding; and Haiku 5.5 (`claude-haiku-5-5`, low effort) for chat, reflection/save reactions, extraction, matching, support, Principle relation judging, declaration routing, and supported still-image descriptions. It keeps the existing Embedding2, audio, GIF and HEIF routes on OpenRouter. Switching generation needs no re-embedding or database migration and does not require an iPhone update. New Claude requests are billed to the Anthropic API account.

For local development, set `WAKA_GENERATION_PROVIDER=anthropic` for `pnpm dev:local`. Its server processes can read the key from the same project-root `.env`; existing database and stack settings stay in `.env.local`. See [.env.example](../.env.example). The browser and mobile app use WAKA's API and require no provider credential.
