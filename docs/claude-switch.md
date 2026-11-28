# Switching hosted generation to Claude

## What the owner does

Put the Anthropic API key on the operator Mac in `~/.config/waka/claude.env` and ask the operator to switch WAKA to Claude. The file contains one line, `ANTHROPIC_API_KEY=`, with the key after the equals sign. Keep the file private (mode 0600). Adding the key by itself leaves the active provider unchanged.

## How the operator switches

1. Release the provider-ready code and deployment workflows to both target branches using the usual checked releases. On production, preserve its existing OpenAI secret mapping and stage-specific settings. Verify the deployed privacy notice includes the conditional Anthropic disclosure. Allow any active deployment to finish.
2. From the release checkout with an authenticated GitHub CLI, run `node scripts/configure-hosted-generation.mjs development anthropic`. This writes the key through stdin to the development Actions secret and selects Claude for the next dev deployment. Run `gh workflow run deploy-dev.yml --repo waka-eng/waka --ref dev`. Verify the new dev run and make one authorized synthetic app request to confirm the account can actually use the model and return a valid result. Keep that request within the approved test budget.
3. After dev passes, run `node scripts/configure-hosted-generation.mjs production anthropic`, then `gh workflow run deploy.yml --repo waka-eng/waka --ref main`. Production uses its GitHub environment and its own SST secret. Verify the automatic runtime audits for the API, worker and scheduled Principle refresh, then verify a synthetic generation result. A configuration audit only verifies bindings.
4. To switch a stage back, run the same configuration command for that stage with `openai` and redeploy it. The original OpenAI Actions secret supplies the key. Each stage changes only when deployed. If a deployment fails after the variable is set, fix and redeploy, or restore the previous variable before the next release.

The hosted default is OpenAI. The Claude profile uses Sonnet 5.5 (`claude-sonnet-5-5`) through direct Anthropic Messages for text generation and supported still-image descriptions. It keeps the existing Embedding2, audio, GIF and HEIF routes on OpenRouter. Switching generation needs no re-embedding or database migration and does not require an iPhone update. New Claude requests are billed to the Anthropic API account.

For local development only, set `WAKA_GENERATION_PROVIDER=anthropic` and `ANTHROPIC_API_KEY` in the private server environment. See [.env.example](../.env.example). The browser and mobile app use WAKA's API and require no provider credential.
