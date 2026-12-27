/** WHAT THIS MOCKS, AND WHY: `fetch` returns synthetic provider envelopes.
 * Real privacy configuration and request construction run, with no live call. */
import {afterEach,expect,it,vi} from 'vitest';
import {callOpenRouter,openRouterPrivacyPreferences} from './openrouter-http.js';
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
/* Security review, 2026-12-27: the safe setting is the DEFAULT, not something
   a deploy has to remember. With nothing set, every request refuses providers
   that collect what they are sent; only an explicit `account` hands the
   choice back to the account's own setting. Retention is unchanged: asked
   for only when set. */
it('refuses data-collecting providers with nothing set, and never weakens an account restriction',()=>{
  vi.stubEnv('WAKA_OPENROUTER_DATA_COLLECTION','');vi.stubEnv('WAKA_OPENROUTER_REQUIRE_ZDR','');expect(openRouterPrivacyPreferences()).toEqual({data_collection:'deny'});
  vi.stubEnv('WAKA_OPENROUTER_REQUIRE_ZDR','0');expect(openRouterPrivacyPreferences()).toEqual({data_collection:'deny'});
  vi.stubEnv('WAKA_OPENROUTER_DATA_COLLECTION','deny');expect(openRouterPrivacyPreferences()).toEqual({data_collection:'deny'});
});
it('hands the choice back to the account only when told to in so many words',()=>{
  vi.stubEnv('WAKA_OPENROUTER_DATA_COLLECTION','account');vi.stubEnv('WAKA_OPENROUTER_REQUIRE_ZDR','');expect(openRouterPrivacyPreferences()).toEqual({});
  /* Zero retention implies no collection, whatever the first setting says. */
  vi.stubEnv('WAKA_OPENROUTER_REQUIRE_ZDR','1');expect(openRouterPrivacyPreferences()).toEqual({data_collection:'deny',zdr:true});
});
it('sends the default on a request that sets nothing, beside the caller\'s own routing',async()=>{
  vi.stubEnv('OPENROUTER_API_KEY','synthetic');vi.stubEnv('WAKA_OPENROUTER_DATA_COLLECTION','');vi.stubEnv('WAKA_OPENROUTER_REQUIRE_ZDR','');
  const fetch=vi.fn<typeof globalThis.fetch>(async()=>new Response(JSON.stringify({choices:[{finish_reason:'stop',message:{content:'{}'}}]})));vi.stubGlobal('fetch',fetch);
  await callOpenRouter({model:'deepseek/deepseek-v4.1-flash-1017',messages:[{role:'user',content:'Synthetic'}],provider:{only:['google-ai-studio'],allow_fallbacks:false}},'conversation reply');
  expect(JSON.parse(fetch.mock.calls[0]![1]!.body as string).provider).toEqual({only:['google-ai-studio'],allow_fallbacks:false,data_collection:'deny'});
});
it('adds restrictive preferences without changing the caller or invoking a fallback',async()=>{
  vi.stubEnv('OPENROUTER_API_KEY','synthetic');vi.stubEnv('WAKA_OPENROUTER_DATA_COLLECTION','deny');vi.stubEnv('WAKA_OPENROUTER_REQUIRE_ZDR','1');
  const fetch=vi.fn<typeof globalThis.fetch>(async()=>new Response(JSON.stringify({error:{message:'No eligible endpoint'}})));vi.stubGlobal('fetch',fetch);
  const input={model:'deepseek/deepseek-v4.1-flash-1017',messages:[{role:'user' as const,content:'Synthetic'}]};
  expect(await callOpenRouter(input,'conversation reply')).toBeNull();expect(fetch).toHaveBeenCalledOnce();
  expect(JSON.parse(fetch.mock.calls[0]![1]!.body as string)).toMatchObject({provider:{data_collection:'deny',zdr:true},model:input.model});
  expect(input).not.toHaveProperty('provider');
});
it.each([{collection:'allow',zdr:'0'},{collection:'deny',zdr:'yes'}])('refuses invalid policy before any dispatch %#',async({collection,zdr})=>{
  vi.stubEnv('OPENROUTER_API_KEY','synthetic');vi.stubEnv('WAKA_OPENROUTER_DATA_COLLECTION',collection);vi.stubEnv('WAKA_OPENROUTER_REQUIRE_ZDR',zdr);
  const fetch=vi.fn();vi.stubGlobal('fetch',fetch);
  await expect(callOpenRouter({model:'deepseek/deepseek-v4.1-flash-1017',messages:[]},'conversation reply')).rejects.toThrow('policy');
  expect(fetch).not.toHaveBeenCalled();
});
