import openAiProfile from './model-profile.json' with { type: 'json' };
import claude from './anthropic-model.json' with { type: 'json' };

/** API, worker, scheduled refresh, and release audits use the same task pins. */
export function hostedModelProfile(provider = 'openai') {
  if (provider === 'openai') return openAiProfile;
  if (provider !== 'anthropic') throw new Error('Hosted generation provider must be openai or anthropic');

  const tasks = Object.keys(openAiProfile).filter(name => name.startsWith('WAKA_MODEL_'));
  return {
    ...openAiProfile,
    ...Object.fromEntries(tasks.map(name => [
      name,
      openAiProfile[name] === 'gpt-6.1-sol' ? claude.opus : claude.sonnet,
    ])),
    WAKA_GENERATION_PROVIDER: 'anthropic',
  };
}

export function generationKeyMatches(deployed, expected) {
  if (expected.provider === 'anthropic') {
    return Boolean(expected.anthropic) && deployed.ANTHROPIC_API_KEY === expected.anthropic &&
      deployed.OPENAI_API_KEY === undefined && deployed.SST_RESOURCE_OpenAiApiKey === undefined;
  }
  return Boolean(expected.openAi) && deployed.OPENAI_API_KEY === expected.openAi &&
    deployed.ANTHROPIC_API_KEY === undefined && deployed.SST_RESOURCE_AnthropicApiKey === undefined;
}
