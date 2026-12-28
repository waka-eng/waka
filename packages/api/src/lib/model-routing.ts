/** Reviewed task routing. Credential presence never overrides an explicit choice. */
import modelProfile from '../../../../infra/model-profile.json';
import anthropicProfile from '../../../../infra/anthropic-model.json';
export type GenerationProvider = 'openai' | 'anthropic' | 'openrouter' | 'gemini';
export class ModelConfigurationError extends Error {constructor(message:string){super(message);this.name='ModelConfigurationError';}}
export const GPT_TERRA = 'gpt-6.1-terra';
export const GPT_SOL = 'gpt-6.1-sol';
export type NativeGptModel = typeof GPT_TERRA | typeof GPT_SOL;
export const CLAUDE_HAIKU = 'claude-haiku-5-5';
export const CLAUDE_SONNET = 'claude-sonnet-5-6';
export const CLAUDE_OPUS = 'claude-opus-5-6';
export type NativeAnthropicModel = typeof CLAUDE_HAIKU | typeof CLAUDE_SONNET | typeof CLAUDE_OPUS;
export const TEXT_TASK_ENV = {
  chat: 'WAKA_MODEL_CHAT', extract: 'WAKA_MODEL_EXTRACT', support: 'WAKA_MODEL_SUPPORT',
  judge: 'WAKA_MODEL_JUDGE', reflect: 'WAKA_MODEL_REFLECT', synthesize: 'WAKA_MODEL_SYNTHESIZE',
  review: 'WAKA_MODEL_TOP_OF_MIND_REVIEW', principles: 'WAKA_MODEL_PRINCIPLES',
  principleJudge: 'WAKA_MODEL_PRINCIPLE_JUDGE', route: 'WAKA_MODEL_ROUTE', image: 'WAKA_MODEL_IMAGE',
  /* An opened save, drawn: its own setting, so it can go to another model alone. */
  picture: 'WAKA_MODEL_PICTURE',
} as const;
export type GenerationTask = keyof typeof TEXT_TASK_ENV;
export function configuredGenerationProvider(): GenerationProvider {
  const selected = process.env.WAKA_GENERATION_PROVIDER?.trim();
  if (!selected) return process.env.OPENROUTER_API_KEY?.trim() ? 'openrouter' : 'gemini';
  if (selected !== 'openai' && selected !== 'anthropic' && selected !== 'openrouter' && selected !== 'gemini') {
    throw new ModelConfigurationError('Unknown generation provider configuration');
  }
  return selected;
}
/** `WAKA_PICTURE_PROVIDER` sends the drawing alone to another provider; unset, it goes where the rest does. */
export function configuredPictureProvider(): GenerationProvider {
  const selected = process.env.WAKA_PICTURE_PROVIDER?.trim();
  if (!selected) return configuredGenerationProvider();
  if (selected !== 'openai' && selected !== 'anthropic' && selected !== 'openrouter' && selected !== 'gemini') throw new ModelConfigurationError('Unknown picture provider configuration');
  return selected;
}
export function nativeGptTask(task: GenerationTask) {
  const model = process.env[TEXT_TASK_ENV[task]]?.trim() || modelProfile[TEXT_TASK_ENV[task]];
  if (model !== GPT_TERRA && model !== GPT_SOL) throw new ModelConfigurationError('Unsupported native GPT task model configuration');
  return { model, effort: task === 'synthesize' ? 'medium' as const : 'low' as const };
}
export function nativeAnthropicTask(task: GenerationTask) {
  const envKey = TEXT_TASK_ENV[task];
  const model = process.env[envKey]?.trim() || anthropicProfile.tasks[envKey];
  if (model !== CLAUDE_HAIKU && model !== CLAUDE_SONNET && model !== CLAUDE_OPUS) {
    throw new ModelConfigurationError('Unsupported native Anthropic task model configuration');
  }
  const effort = task === 'synthesize'
    ? 'medium' as const
    : task === 'chat' && model === CLAUDE_HAIKU
      ? 'none' as const
      : 'low' as const;
  return { model, effort };
}

/** Also used by the retained OR adapter: Sol must never inherit disabled reasoning. */
export function gptCapabilities(model: string, synthesis = false) {
  if (![GPT_TERRA, GPT_SOL, 'openai/'+GPT_TERRA, 'openai/'+GPT_SOL].includes(model)) return null;
  return { effort: synthesis ? 'medium' as const : 'low' as const, strictSchema: true };
}
