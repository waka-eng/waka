import { createDirectModelProvider } from './direct-model-provider.js';
import { callAnthropicText, requireAnthropicApiKey } from './anthropic-http.js';
import { nativeAnthropicTask, TEXT_TASK_ENV, type GenerationTask } from './model-routing.js';

export function createAnthropicModelProvider() {
  for (const task of Object.keys(TEXT_TASK_ENV) as GenerationTask[]) nativeAnthropicTask(task);
  const apiKey = requireAnthropicApiKey();
  return createDirectModelProvider('anthropic', nativeAnthropicTask,
    (task, request, _schema, label, signal) => callAnthropicText(task, request, label, {apiKey, signal}));
}
