/** Stage configuration inventory. Secrets are accepted only from that stage;
 * neither the report nor the approved-default map contains secret values. */
export const STAGE_OPTION_KEYS=['WAKA_OPENROUTER_DATA_COLLECTION','WAKA_OPENROUTER_REQUIRE_ZDR','WAKA_OPERATIONS_ALERT_TOPIC_ARN','WAKA_ALERT_SNS_TOPIC_ARN','WAKA_TRUSTED_PROXY_HOPS','WAKA_APPLE_CLIENT_IDS','WAKA_COHORTS','WAKA_COHORT_ORGANIZERS','WAKA_TIRO','WAKA_APNS','WAKA_APNS_KEY_ID','WAKA_APNS_TEAM_ID','WAKA_APNS_BUNDLE_ID','WAKA_APNS_SANDBOX','WAKA_FCM'];
export function stageDefaults(stage) {
  if(!['production','development'].includes(stage))throw Error('Choose production or development');
  const origin=stage==='production'?'https://waka.im':'https://dev.waka.im';
  return {AWS_REGION:'us-west-2',AWS_DEFAULT_REGION:'us-west-2',ATTACHMENTS_REGION:'us-west-2',NODE_ENV:'production',WAKA_STAGE:stage,
    PUBLIC_API_URL:origin,PUBLIC_WEB_URL:origin,OPENROUTER_GENERATION_MODEL:'deepseek/deepseek-v4.1-flash-1017',
    WAKA_MODEL_SYNTHESIZE:'openai/gpt-6.1-terra',WAKA_MODEL_TOP_OF_MIND_REVIEW:'openai/gpt-6.1-terra',
    WAKA_CONVERSATION_REPLIES:'1',WAKA_MODEL_CHAT:'deepseek/deepseek-v4.1-flash-1017'};
}
export function stageEnvAdditions(stage,current) {
  const defaults=stageDefaults(stage),out={};
  for(const [key,value] of Object.entries(defaults))if(!(key in current))out[key]=value;
  for(const [canonical,legacy] of [['AWS_ACCESS_KEY_ID','AWS_ACCESS_KEY_ID_APP'],['AWS_SECRET_ACCESS_KEY','AWS_SECRET_ACCESS_KEY_APP']]) {
    if(!(canonical in current)&&current[legacy])out[canonical]=current[legacy];
  }
  for(const key of [...STAGE_OPTION_KEYS,'ATTACHMENTS_BUCKET','WAKA_VAULT_BUCKET'])if(!(key in current))out[key]='';
  return out;
}
export function validateStageOptions(env) {
  const collection=env.WAKA_OPENROUTER_DATA_COLLECTION,zdr=env.WAKA_OPENROUTER_REQUIRE_ZDR;
  if(collection&&collection!=='deny')throw Error('Invalid WAKA_OPENROUTER_DATA_COLLECTION');
  if(zdr&&!['0','1'].includes(zdr))throw Error('Invalid WAKA_OPENROUTER_REQUIRE_ZDR');
  // Sign in with Apple's public client ids (docs/operations/sign-in-with-apple.md):
  // reverse-DNS ids, comma separated, at most one that is not an app's bundle id.
  if(env.WAKA_APPLE_CLIENT_IDS){
    const ids=env.WAKA_APPLE_CLIENT_IDS.split(',').map(id=>id.trim());
    if(ids.some(id=>!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,62}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,62}[A-Za-z0-9])?){1,8}$/.test(id))
      ||ids.filter(id=>!['im.waka.app','im.waka.app.dev','im.waka.app.test'].includes(id)).length>1)throw Error('Invalid WAKA_APPLE_CLIENT_IDS');
  }
  for(const key of ['WAKA_OPERATIONS_ALERT_TOPIC_ARN','WAKA_ALERT_SNS_TOPIC_ARN'])if(env[key]&&!/^arn:aws:sns:us-west-2:\d{12}:[A-Za-z0-9_-]{1,256}$/.test(env[key]))throw Error(`Invalid ${key}`);
  // A program is on whole or not at all (docs/operations/the-week-runbook.md):
  // with no organizer nobody can make one, and an organizer who is not an admin
  // is sent home by /cohort-console without a word. The message names settings only.
  if(env.WAKA_COHORTS&&!['0','1'].includes(env.WAKA_COHORTS))throw Error('Invalid WAKA_COHORTS');
  if(env.WAKA_COHORTS==='1'){
    const addresses=(value,by)=>(value??'').split(by).map(one=>one.trim().toLowerCase()).filter(Boolean);
    const organizers=addresses(env.WAKA_COHORT_ORGANIZERS,','),admins=new Set(addresses(env.WAKA_ADMIN_EMAILS,/[\s,;]+/));
    const refuse=plain=>{throw Object.assign(Error(plain),{plain});};
    if(!organizers.length||organizers.some(one=>!/^[^\s@,;]+@[^\s@,;]+$/.test(one)))refuse('WAKA_COHORTS is on, and WAKA_COHORT_ORGANIZERS is empty or not a list of addresses.');
    if(organizers.some(one=>!admins.has(one)))refuse('WAKA_COHORTS is on, and an address in WAKA_COHORT_ORGANIZERS is not in WAKA_ADMIN_EMAILS.');
  }
  if(env.WAKA_TIRO&&env.WAKA_TIRO!=='on')throw Error('Invalid WAKA_TIRO');
  if(env.WAKA_TIRO==='on'){
    const tiroKey=env.TIRO_API_KEY??'';
    if(!/^[\x21-\x7e]{1,128}\.[\x21-\x7e]{8,512}$/.test(tiroKey))throw Error('WAKA_TIRO is on, and TIRO_API_KEY is missing or malformed.');
  }
  if(env.WAKA_APNS&&env.WAKA_APNS!=='on')throw Error('Invalid WAKA_APNS');
  if(env.WAKA_APNS==='on'){
    if(!/^[A-Z0-9]{10}$/.test((env.WAKA_APNS_KEY_ID??'').trim())||!/^[A-Z0-9]{10}$/.test((env.WAKA_APNS_TEAM_ID??'').trim()))throw Error('WAKA_APNS is on, and WAKA_APNS_KEY_ID or WAKA_APNS_TEAM_ID is missing or malformed.');
    if(!(env.APNS_KEY_P8??'').trim())throw Error('WAKA_APNS is on, and APNS_KEY_P8 is missing.');
  }
  if(env.WAKA_APNS_SANDBOX&&!['0','1'].includes(env.WAKA_APNS_SANDBOX))throw Error('Invalid WAKA_APNS_SANDBOX');
  if(env.WAKA_FCM&&env.WAKA_FCM!=='on')throw Error('Invalid WAKA_FCM');
  if(env.WAKA_FCM==='on'&&!(env.FCM_SERVICE_ACCOUNT_JSON??'').trim())throw Error('WAKA_FCM is on, and FCM_SERVICE_ACCOUNT_JSON is missing.');
  // Topology remains deliberately unattested; do not synthesize a hop count.
  // WAKA_TRUSTED_PROXY_HOPS IS REFUSED ON EVERY DEPLOYED STAGE FOR NOW: the
  // API's Function URL is publicly reachable, so a caller going around
  // CloudFront writes the very X-Forwarded-For a hop count would trust. To
  // enable it later: (1) give the Function URL AWS_IAM auth, (2) put
  // CloudFront Origin Access Control in front of it, (3) restrict the
  // function's resource policy so lambda:InvokeFunctionUrl is allowed only
  // for that distribution (aws:SourceArn), then (4) lift this refusal and the
  // production release audit's (checks.proxyHopsUnset) in the same change.
  // The full prerequisite: docs/operations/first-visit-origin.md.
  if(env.WAKA_TRUSTED_PROXY_HOPS)throw Error(/^\d+$/.test(env.WAKA_TRUSTED_PROXY_HOPS)?'WAKA_TRUSTED_PROXY_HOPS is refused on deployed stages until the API origin is private (see stage-env-policy.mjs)':'Invalid WAKA_TRUSTED_PROXY_HOPS');
}
export function redactedStageInventory(stage,current,additions={}) {
  const values={...current,...additions};
  return Object.keys(values).sort().map(key=>({key,status:!values[key]?'missing/unset':Object.hasOwn(additions,key)?key.startsWith('AWS_')&&key.includes('KEY')?'same-stage credential mapping':'source-established default':'existing value preserved'}));
}
