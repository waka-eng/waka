import { createDirectModelProvider } from './direct-model-provider.js';
import { callAnthropicText, requireAnthropicApiKey } from './anthropic-http.js';
import { nativeAnthropicTask } from './model-routing.js';

export function createAnthropicModelProvider() {
  const {model} = nativeAnthropicTask('chat');
  const apiKey = requireAnthropicApiKey();
  return createDirectModelProvider('anthropic', nativeAnthropicTask,
    (task, request, _schema, label) => callAnthropicText(task, request, label, {apiKey}), model);
}
