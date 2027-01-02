/** Check exported stage configuration without printing credentials or making
 * network calls. Passing origins is not proof of proxy topology or isolation. */
import {hostedModelProfile} from '../infra/hosted-generation.mjs';
export function verifyRuntimeConfiguration(config,stage,provider=process.env.WAKA_GENERATION_PROVIDER){
  const modelProfile=hostedModelProfile(provider);
  const expected={development:'https://dev.waka.im',dev:'https://dev.waka.im',production:'https://waka.im'}[stage];
  if(!expected)throw new Error('An explicit development/dev/production stage is required');
  if(!config||typeof config!=='object')throw new Error('Runtime configuration is missing');
  for(const name of ['api','worker']){
    const env=config[name];if(!env||typeof env!=='object')throw new Error(`${name} configuration is missing`);
    for(const key of ['PUBLIC_WEB_URL','PUBLIC_API_URL']){
      let url;try{url=new URL(env[key]);}catch{throw new Error(`${name} ${key} must be an explicit trusted HTTPS origin`);}
      if(url.origin!==expected||url.username||url.password||url.search||url.hash||url.pathname!=='/')throw new Error(`${name} ${key} does not match the requested stage origin`);
    }
    if(env.NODE_ENV!=='production'||env.WAKA_INSECURE_COOKIES==='1')throw new Error(`${name} cookie security configuration is unsafe`);
    if(env.WAKA_STAGE!==stage)throw new Error(`${name} stage tag does not match the requested stage`);
    if(env.OPENROUTER_GENERATION_MODEL!=='deepseek/deepseek-v4.1-flash-1017')throw new Error(`${name} generation model is not the approved pin`);
    if(!Object.entries(modelProfile).every(([key,value])=>env[key]===value))throw new Error(`${name} generation profile does not match the reviewed task/provider configuration`);
    if(env.WAKA_ENRICHMENT_ALLOWED_HOSTS?.trim())throw new Error(`${name} enrichment allowlist must not include fixture/private-address overrides`);
  }
  /* A declared hop count on a deployed stage is allowed ONLY on the API and
     ONLY while the API origin is locked to CloudFront (`WAKA_EDGE_ORIGIN_LOCK=1`,
     docs/operations/first-visit-origin.md). The background worker never sits
     behind CloudFront and must never carry proxy hop or edge-lock flags. */
  const workerHops=config.worker.WAKA_TRUSTED_PROXY_HOPS;
  if(workerHops!=null&&String(workerHops).trim()!=='')throw new Error('worker trusted proxy hops are refused on deployed stages');
  if(config.worker.WAKA_EDGE_ORIGIN_LOCK!=null&&String(config.worker.WAKA_EDGE_ORIGIN_LOCK).trim()!=='')throw new Error('worker edge origin lock must be unset');
  const apiRaw=config.api.WAKA_TRUSTED_PROXY_HOPS;
  const apiHops=apiRaw==null||String(apiRaw).trim()===''?null:Number(apiRaw);
  const edgeLocked=config.api.WAKA_EDGE_ORIGIN_LOCK==='1';
  if(apiHops!==null&&(!Number.isInteger(apiHops)||apiHops<0||apiHops>16))throw new Error('Trusted proxy hop configuration is invalid');
  if(apiHops!==null&&(!edgeLocked||apiHops!==1))throw new Error('api trusted proxy hops are refused on deployed stages until the API origin is locked to CloudFront');
  return {stage,trustedOrigins:true,secureCookies:true,fixtureOverridesAbsent:true,approvedGenerationModel:true,
    proxyTopologyDeclared:apiHops===1,proxyTopologyVerified:edgeLocked&&apiHops===1,databaseIsolationVerified:false,
    providerPrivacyVerified:false,monetaryLimitsVerified:false};
}
