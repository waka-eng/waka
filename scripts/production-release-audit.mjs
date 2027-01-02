/** Read-only deployment acceptance. Secrets never leave the in-memory reader. */
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {hostedModelProfile,generationKeyMatches} from '../infra/hosted-generation.mjs';
import {readAuditAwsJson,readAuditOutputs,auditFailure,printAuditReport} from './audit-diagnostics.mjs';
const list=value=>Array.isArray(value)?value:[value];
const document=value=>typeof value==='string'?JSON.parse(decodeURIComponent(value)):value;
export function scopedS3SendPolicy(value,queueArn,bucket,account){
 const statements=list(document(value)?.Statement??[]),allow=statements.filter(s=>s.Effect==='Allow');
 return allow.length===1&&allow.every(s=>!s.NotAction&&!s.NotResource&&Object.keys(s.Principal??{}).join()==='Service'&&
  list(s.Principal.Service).join()==='s3.amazonaws.com'&&list(s.Action).join()==='sqs:SendMessage'&&list(s.Resource).join()===queueArn&&
  list(s.Condition?.ArnEquals?.['aws:SourceArn']).join()===`arn:aws:s3:::${bucket}`&&list(s.Condition?.StringEquals?.['aws:SourceAccount']).join()===account);
}
export function isolatedCleanupRole({roleArn,queueArn,bucket,read}){
 const roleName=roleArn.split('/').at(-1),role=read(['iam','get-role','--role-name',roleName]).Role;
 const trust=list(document(role?.AssumeRolePolicyDocument)?.Statement??[]).filter(s=>s.Effect==='Allow');
 if(role?.Arn!==roleArn||trust.length!==1||Object.keys(trust[0].Principal??{}).join()!=='Service'||list(trust[0].Principal.Service).join()!=='lambda.amazonaws.com'||list(trust[0].Action).join()!=='sts:AssumeRole')return false;
 const managed=read(['iam','list-attached-role-policies','--role-name',roleName]).AttachedPolicies??[];
 const approvedManaged=new Set(['arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole','arn:aws:iam::aws:policy/AWSXRayDaemonWriteAccess']);
 if(managed.some(p=>!approvedManaged.has(p.PolicyArn)))return false;
 const names=read(['iam','list-role-policies','--role-name',roleName]).PolicyNames??[];
 const bucketArn=`arn:aws:s3:::${bucket}`;
 const required=new Map([
  ['sqs:ChangeMessageVisibility',queueArn],['sqs:DeleteMessage',queueArn],
  ['sqs:GetQueueAttributes',queueArn],['sqs:GetQueueUrl',queueArn],['sqs:ReceiveMessage',queueArn],
  ['s3:ListBucketVersions',bucketArn],['s3:DeleteObject',`${bucketArn}/*`],['s3:DeleteObjectVersion',`${bucketArn}/*`],
 ]);
 const granted=new Set();
 for(const name of names){
  const p=read(['iam','get-role-policy','--role-name',roleName,'--policy-name',name]);
  for(const s of list(document(p.PolicyDocument)?.Statement??[])){
   if(s.Effect!=='Allow')continue;if(s.NotAction||s.NotResource)return false;
   const actions=list(s.Action),resources=list(s.Resource);
   if(!actions.length||!resources.length)return false;
   if(actions.every(a=>['logs:CreateLogGroup','logs:CreateLogStream','logs:PutLogEvents','logs:DescribeLogStreams','xray:PutTraceSegments','xray:PutTelemetryRecords'].includes(a)))continue;
   // IAM applies all actions to all resources in a statement.
   for(const action of actions){
    const resource=required.get(action);
    if(!resource||resources.some(r=>r!==resource))return false;
    granted.add(action);
   }
  }
 }
 return granted.size===required.size;
}
export function auditProductionRelease({outputs,expected,read}){
 const modelProfile=hostedModelProfile(expected.provider);
 const checks={},resources={};
 const account=read(['sts','get-caller-identity']).Account;
 const environments={};
 for(const [role,output] of [['api','apiFunctionName'],['worker','backgroundWorkerFunctionName'],['principleRefresh','principleRefreshFunctionName']]){
  const name=outputs[output];
  if(typeof name!=='string'||!name){checks[role+'Identity']=false;checks.signupAdmissionIsolated=false;continue;}
  const fn=read(['lambda','get-function-configuration','--function-name',name]),env=fn.Environment?.Variables??{};
  environments[role]=env;resources[role]=name;
  const mode=expected.signupMode;
  const configured=mode==='turnstile'&&[expected.turnstileSiteKey,expected.turnstileSecret].every(v=>typeof v==='string'&&/^[\x21-\x7e]{10,256}$/.test(v)&&!(/^[123]x0/.test(v)));
  const noChallengeMaterial=['WAKA_TURNSTILE_SECRET','WAKA_TURNSTILE_SITE_KEY','SST_RESOURCE_TurnstileSecret'].every(key=>env[key]===undefined);
  const apiModeMatches=env.WAKA_SIGNUP_ADMISSION===mode&&(
   mode==='closed'||mode==='off' ? noChallengeMaterial&&(mode==='closed'||env.PUBLIC_WEB_URL==='https://waka.im') :
   configured&&env.PUBLIC_WEB_URL==='https://waka.im'&&env.WAKA_TURNSTILE_SITE_KEY===expected.turnstileSiteKey&&env.WAKA_TURNSTILE_SECRET===expected.turnstileSecret
  );
  const signupMatches=role==='api'?apiModeMatches:env.WAKA_SIGNUP_ADMISSION===undefined&&noChallengeMaterial;
  checks.signupAdmissionIsolated=(checks.signupAdmissionIsolated??true)&&signupMatches;
  checks[role+'Identity']=typeof account==='string'&&/^\d{12}$/.test(account)&&fn.FunctionName===name&&fn.FunctionArn===`arn:aws:lambda:us-west-2:${account}:function:${name}`;
  let app;try{app=JSON.parse(env.SST_RESOURCE_App??'null');}catch{}
  checks[role+'StageProduction']=env.WAKA_STAGE==='production'&&app?.name==='waka'&&app?.stage==='production';
  checks[role+'DatabaseMatches']=!!expected.database&&env.DB_CONNECTION_URL===expected.database;
  checks[role+'OpenRouterMatches']=!!expected.openRouter&&env.OPENROUTER_API_KEY===expected.openRouter;
  checks[role+(expected.provider==='anthropic'?'AnthropicMatches':'OpenAiMatches')]=generationKeyMatches(env,expected);
  checks[role+'ModelProfileMatches']=Object.entries(modelProfile).every(([key,value])=>env[key]===value);
  checks[role+'ChatEnabled']=env.WAKA_CONVERSATION_REPLIES==='1';
  checks[role+'ChatModelMatches']=env.WAKA_MODEL_CHAT===modelProfile.WAKA_MODEL_CHAT;
  checks[role+'AdminClosed']=!['WAKA_ENABLE_ADMIN_ROUTES','WAKA_SHOW_INTERNAL_STATUS','WAKA_ENABLE_BACKGROUND_JOBS_ADMIN'].some(k=>['1','true'].includes(env[k]));
  checks[role+'AttachmentsPreserved']=env.ATTACHMENTS_BUCKET===expected.attachments;
  checks[role+'VaultPreserved']=env.WAKA_VAULT_BUCKET===expected.vault;
  checks[role+(role==='api'?'NewHumanEnrollmentEnabled':'NewHumanEnrollmentOff')]=role==='api'?env.WAKA_ENROLL_NEW_EMPTY_HUMAN_EMBEDDING_2==='1':env.WAKA_ENROLL_NEW_EMPTY_HUMAN_EMBEDDING_2===undefined;
  checks.signupAdmissionIsolated=checks.signupAdmissionIsolated===true&&checks[role+'Identity']===true&&checks[role+'StageProduction']===true;
  if(role!=='api'){
   const noTiroSecret=['TIRO_API_KEY','SST_RESOURCE_TiroApiKey'].every(key=>env[key]===undefined);
   checks.tiroSecretIsolated=(checks.tiroSecretIsolated??true)&&noTiroSecret;
   const noPushSecret=['APNS_KEY_P8','SST_RESOURCE_ApnsKeyP8','FCM_SERVICE_ACCOUNT_JSON','SST_RESOURCE_FcmServiceAccountJson'].every(key=>env[key]===undefined);
   checks.pushSecretIsolated=(checks.pushSecretIsolated??true)&&noPushSecret;
   const noEdgeFlags=['WAKA_EDGE_ORIGIN_LOCK','WAKA_TRUSTED_PROXY_HOPS'].every(key=>env[key]===undefined);
   checks.edgeOriginLocked=(checks.edgeOriginLocked??true)&&noEdgeFlags;
  }
 }
 const a=environments.api??{};
 /* The API Function URL is locked to CloudFront (`WAKA_EDGE_ORIGIN_LOCK=1`),
    so `WAKA_TRUSTED_PROXY_HOPS=1` (or unset when temporarily suspended for a
    single-NAT event) is safe on the API and stays absent on workers/cleanup. */
 checks.edgeOriginLocked=(checks.edgeOriginLocked??true)&&a.WAKA_EDGE_ORIGIN_LOCK==='1';
 checks.proxyHopsSafe=a.WAKA_TRUSTED_PROXY_HOPS===undefined||a.WAKA_TRUSTED_PROXY_HOPS===''||(a.WAKA_EDGE_ORIGIN_LOCK==='1'&&a.WAKA_TRUSTED_PROXY_HOPS==='1');
 checks.workerPointer=a.WAKA_BACKGROUND_WORKER_FUNCTION===outputs.backgroundWorkerFunctionName;
 checks.outputStoresPreserved=outputs.attachmentsBucket===expected.attachments&&outputs.vaultBucket===expected.vault;
 const notifications=read(['s3api','get-bucket-notification-configuration','--bucket',expected.attachments]);
 const events=(notifications.QueueConfigurations??[]).filter(n=>n.Events?.includes('s3:ObjectCreated:*')&&/^arn:aws:sqs:us-west-2:\d+:waka-production-/.test(n.QueueArn));
 checks.completedPutNotification=events.length===1;
 if(events.length===1){
  const arn=events[0].QueueArn,name=arn.split(':').at(-1),account=arn.split(':')[4];
  const url=read(['sqs','get-queue-url','--queue-name',name,'--queue-owner-aws-account-id',account]).QueueUrl;
  const attrs=read(['sqs','get-queue-attributes','--queue-url',url,'--attribute-names','All']).Attributes??{};
  const redrive=JSON.parse(attrs.RedrivePolicy??'{}');
  checks.sendPolicyScoped=scopedS3SendPolicy(attrs.Policy,arn,expected.attachments,account);
  checks.queueVisibility=attrs.VisibilityTimeout==='180';checks.queueRetention=attrs.MessageRetentionPeriod==='1209600';checks.redrive=String(redrive.maxReceiveCount)==='5'&&/^arn:aws:sqs:us-west-2:\d+:waka-production-/.test(redrive.deadLetterTargetArn??'');
  const mappings=read(['lambda','list-event-source-mappings','--event-source-arn',arn]).EventSourceMappings??[];
  checks.cleanupMapping=mappings.length===1&&mappings[0].State==='Enabled'&&mappings[0].BatchSize===1&&mappings[0].FunctionResponseTypes?.includes('ReportBatchItemFailures')===true;
  if(mappings.length===1){
   const mapping=mappings[0],functionArn=mapping.FunctionArn,consumer=read(['lambda','get-function-configuration','--function-name',functionArn]);
   const env=consumer.Environment?.Variables??{};resources.cleanupConsumer=functionArn.split(':function:').at(-1);resources.cleanupFunctionArn=functionArn;
   checks.cleanupIamIsolated=isolatedCleanupRole({roleArn:consumer.Role,queueArn:arn,bucket:expected.attachments,read});
   resources.cleanupRole=consumer.Role?.split('/').at(-1);
   // Generated nested-function names need not contain the app/stage prefix.
   // Bind identity to the exact queue mapping, function ARN and SST stack,
   // then attest each runtime boundary separately for useful diagnostics.
   let app;try{app=JSON.parse(env.SST_RESOURCE_App??'{}');}catch{app={};}
   checks.cleanupFunctionBinding=mapping.EventSourceArn===arn&&consumer.FunctionArn===functionArn&&
    functionArn.startsWith(`arn:aws:lambda:us-west-2:${account}:function:`);
   checks.cleanupStackIdentity=app.name==='waka'&&app.stage==='production';
   checks.cleanupTimeout=consumer.Timeout===30;
   checks.cleanupDatabaseMatches=!!expected.database&&env.DB_CONNECTION_URL===expected.database;
   checks.cleanupBucketMatches=env.ATTACHMENTS_BUCKET===expected.attachments;
   checks.cleanupRegionMatches=env.ATTACHMENTS_REGION==='us-west-2';
   checks.cleanupNoSignupSecrets=['WAKA_TURNSTILE_SECRET','WAKA_TURNSTILE_SITE_KEY','WAKA_SIGNUP_ADMISSION','SST_RESOURCE_TurnstileSecret'].every(key=>env[key]===undefined);
   checks.signupAdmissionIsolated=checks.signupAdmissionIsolated===true&&checks.cleanupNoSignupSecrets;
   checks.tiroSecretIsolated=checks.tiroSecretIsolated===true&&['TIRO_API_KEY','SST_RESOURCE_TiroApiKey'].every(key=>env[key]===undefined);
   checks.pushSecretIsolated=checks.pushSecretIsolated===true&&['APNS_KEY_P8','SST_RESOURCE_ApnsKeyP8','FCM_SERVICE_ACCOUNT_JSON','SST_RESOURCE_FcmServiceAccountJson'].every(key=>env[key]===undefined);
   checks.edgeOriginLocked=checks.edgeOriginLocked===true&&['WAKA_EDGE_ORIGIN_LOCK','WAKA_TRUSTED_PROXY_HOPS'].every(key=>env[key]===undefined);
   checks.cleanupNoModelKeys=!env.OPENROUTER_API_KEY&&!env.GEMINI_API_KEY&&!env.OPENAI_API_KEY&&!env.ANTHROPIC_API_KEY&&!env.SST_RESOURCE_AnthropicApiKey&&!env.SST_RESOURCE_OpenAiApiKey;
   checks.cleanupIsolated=['cleanupFunctionBinding','cleanupStackIdentity','cleanupTimeout','cleanupDatabaseMatches','cleanupBucketMatches','cleanupRegionMatches','cleanupNoModelKeys','cleanupNoSignupSecrets'].every(key=>checks[key]===true);
  }
  if(checks.redrive){
   const dlqName=redrive.deadLetterTargetArn.split(':').at(-1),dlqUrl=read(['sqs','get-queue-url','--queue-name',dlqName,'--queue-owner-aws-account-id',account]).QueueUrl;
   checks.dlqRetention=read(['sqs','get-queue-attributes','--queue-url',dlqUrl,'--attribute-names','MessageRetentionPeriod']).Attributes?.MessageRetentionPeriod==='1209600';
   resources.queue=name;resources.dlq=dlqName;
  }
 }
 checks.signupAdmissionIsolated=checks.signupAdmissionIsolated===true&&checks.cleanupNoSignupSecrets===true&&checks.cleanupIsolated===true;
 return {stage:'production',observedAt:new Date().toISOString(),checks,resources,passed:Object.values(checks).every(v=>v===true),actualLatePutExercise:false,externalAlertDeliveryVerified:false,finiteErasureSlaEstablished:false};
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const outputs=readAuditOutputs();
  const report=auditProductionRelease({outputs,expected:{database:process.env.DB_CONNECTION_URL,openRouter:process.env.OPENROUTER_API_KEY,provider:process.env.WAKA_GENERATION_PROVIDER,anthropic:process.env.ANTHROPIC_API_KEY,openAi:process.env.OPENAI_API_KEY,attachments:'waka-production-attachmentsbucket-rceuztkc',vault:'waka-production-vaultbucket-baskzfwm',signupMode:process.env.WAKA_SIGNUP_ADMISSION||'closed',turnstileSiteKey:process.env.WAKA_TURNSTILE_SITE_KEY,turnstileSecret:process.env.WAKA_TURNSTILE_SECRET},read:readAuditAwsJson});
  printAuditReport(report,'production-release-audit.json');
 }catch(error){printAuditReport(auditFailure('release_audit',error,{actualLatePutExercise:false,externalAlertDeliveryVerified:false,finiteErasureSlaEstablished:false}),'production-release-audit.json');}
}
