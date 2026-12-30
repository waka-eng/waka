import {createDirectModelProvider} from './direct-model-provider.js';
import {callOpenAi,openAiTextRequest} from './openai-http.js';
import {nativeGptTask} from './model-routing.js';

export function createOpenAiModelProvider() {
  return createDirectModelProvider('openai', nativeGptTask,
    (task, request, schema, label, signal) => callOpenAi(openAiTextRequest(task, request, schema), label, {signal}));
}
