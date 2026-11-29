#!/usr/bin/env python3
"""Keyless C1/reconcile operator. Preparation only; no live authority.
Development by default; production only with --target production, the exact
typed --expect-identity and, for C1, a typed per-operation confirmation.
AWS returns full config to CLI memory; --query narrows stdout, not service IAM.
A fatal/nonzero/missing child receipt is UNKNOWN, never mutation replay.
"""
import argparse, hashlib, json, os, re, stat, subprocess, sys
from pathlib import Path
from datetime import datetime,timezone
from urllib.parse import urlparse,parse_qs
ACCOUNT='182498323408'
WORKER='waka-development-BackgroundWorkerFunction-xxbrbmcx'
ARN=f'arn:aws:lambda:us-west-2:{ACCOUNT}:function:{WORKER}'
EXPECTED_DB_SHA='6fabf56590aab323e5eacfd976ce05566cde21553297c2edaa3f08d7ea6bebda'
# Reviewed production identity. Selected only by --target production plus the
# exact typed --expect-identity. Its DB URI SHA256 must be pinned here by a
# reviewed commit; while empty, every production invocation refuses.
PRODUCTION_ACCOUNT='182498323408'
PRODUCTION_WORKER='waka-production-BackgroundWorkerFunction-bantheuk'
PRODUCTION_DB_SHA=''
TARGETS={'development':{'account':ACCOUNT,'worker':WORKER,'arn':ARN,'stage':'development','db':EXPECTED_DB_SHA},
 'production':{'account':PRODUCTION_ACCOUNT,'worker':PRODUCTION_WORKER,'arn':f'arn:aws:lambda:us-west-2:{PRODUCTION_ACCOUNT}:function:{PRODUCTION_WORKER}','stage':'production','db':PRODUCTION_DB_SHA}}
class Refusal(Exception):
    def __init__(self,code):self.code=code

def digest(v):return hashlib.sha256(v).hexdigest()
def aws(args):
    r=subprocess.run(['aws',*args,'--cli-connect-timeout','5','--cli-read-timeout','8'],capture_output=True,text=True,timeout=12,env={**os.environ,'AWS_MAX_ATTEMPTS':'1','AWS_PAGER':''})
    if r.returncode or len(r.stdout.encode())>65536:raise Refusal('aws_read_refused')
    try:return json.loads(r.stdout)
    except Exception:raise Refusal('aws_json')
def identity_string(t):return f"{t['stage']}:{t['account']}:{t['worker']}"
def select_target(a):
    # Development stays the default and needs nothing new. Production needs
    # the exact typed identity and a reviewed source DB pin, before any tool.
    if a.target not in TARGETS:raise Refusal('unknown_target')
    t=TARGETS[a.target]
    if a.target=='production':
        if not re.fullmatch(r'[a-f0-9]{64}',t['db']):raise Refusal('production_unpinned')
        if a.expect_identity!=identity_string(t):raise Refusal('production_identity')
    elif a.expect_identity is not None and a.expect_identity!=identity_string(t):raise Refusal('target_identity')
    return t
def read_confirmation():
    if not sys.stdin.isatty():raise Refusal('confirmation_required')
    return sys.stdin.readline().rstrip('\n')
def confirm(lines,phrase):
    # stderr only: stdout stays the single closed JSON receipt.
    sys.stderr.write('\n'.join(lines)+f'\nTo proceed type exactly: {phrase}\n> ');sys.stderr.flush()
    if read_confirmation()!=phrase:raise Refusal('confirmation_refused')
def run_cutover_child(argv,*,input,env):
    # Own exactly this spawned child. Preserve actual exit on hard timeout;
    # no process group/backend kill and no retry/uncaught-error swallowing.
    child=subprocess.Popen(argv,stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,env=env)
    timed_out=False
    try:stdout,stderr=child.communicate(input=input,timeout=6)
    except subprocess.TimeoutExpired:
        timed_out=True;child.kill();stdout,stderr=child.communicate()
    return subprocess.CompletedProcess(argv,child.returncode,stdout,stderr),timed_out

def receipt_acceptance(r,mode,operation_sha,bundle_sha,intent_sha):
    # Never pass through raw child stderr/stdout or unknown fields.
    if r.returncode!=0:raise Refusal('child_unknown')
    if len(r.stdout.encode())>16384:raise Refusal('receipt_size')
    try:v=json.loads(r.stdout)
    except Exception:raise Refusal('child_unknown')
    keys={'passed','mode','executionRegion','runtimeConfigurationRegion','bundleSha256','operationSha256','intentSha256','profiles','outcome','providerCalls','memoryTextMutations','currentCoverageProven','billingProven','activationReplayAuthorized','privateMetadataSha256','privateMetadataBytes','privateMetadataMode'}
    if not isinstance(v,dict) or set(v)!=keys or v['passed'] is not True or v['mode']!=mode or v['bundleSha256']!=bundle_sha or v['operationSha256']!=operation_sha or v['intentSha256']!=intent_sha or v['executionRegion']!='us-east-1' or v['runtimeConfigurationRegion']!='us-west-2':raise Refusal('child_unknown')
    if v['outcome'] not in (['activated'] if mode=='C1' else ['after','before_or_in_flight','hold']) or type(v['profiles']) is not int or not 1<=v['profiles']<=32:raise Refusal('receipt')
    if any(type(v[k]) is not int or v[k]!=0 for k in ['providerCalls','memoryTextMutations']) or any(v[k] is not False for k in ['currentCoverageProven','billingProven','activationReplayAuthorized']):raise Refusal('receipt')
    if not isinstance(v['privateMetadataSha256'],str) or not re.fullmatch(r'[a-f0-9]{64}',v['privateMetadataSha256']) or type(v['privateMetadataBytes']) is not int or not 0<v['privateMetadataBytes']<=16384 or v['privateMetadataMode']!='0600':raise Refusal('receipt')
    return v

def main():
    global sql_may_have_started,child_exit,child_deadline
    sql_may_have_started=False;child_exit=None;child_deadline=False
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--execute-reviewed',action='store_true')
    for n in ['bundle','operation','invocation','approved-bundle-sha','approved-operation-sha','approved-operator-sha']:p.add_argument('--'+n,required=True)
    p.add_argument('--target',default='development');p.add_argument('--expect-identity')
    a=p.parse_args()
    if not a.execute_reviewed:raise Refusal('explicit_execution_required')
    if any(not re.fullmatch(r'[a-f0-9]{64}',v) for v in [a.approved_bundle_sha,a.approved_operation_sha,a.approved_operator_sha]):raise Refusal('approval_hash')
    if digest(Path(__file__).read_bytes())!=a.approved_operator_sha or digest(Path(a.bundle).read_bytes())!=a.approved_bundle_sha:raise Refusal('source_guard')
    op=Path(a.operation)
    if op.is_symlink() or not op.is_file() or stat.S_IMODE(op.stat().st_mode)!=0o600 or op.stat().st_size>32768:raise Refusal('operation_private')
    body=op.read_bytes()
    if digest(body)!=a.approved_operation_sha:raise Refusal('operation_hash')
    operation=json.loads(body)
    if json.dumps(operation,ensure_ascii=False,separators=(',',':')).encode()!=body:raise Refusal('canonical_json_required')
    mode={'embedding-cutover-v1':'C1','embedding-cutover-read-v1':'C1_reconcile'}.get(operation.get('version'))
    t=select_target(a)
    if mode is None or operation.get('approvedDbSha256')!=t['db']:raise Refusal('operation')
    try:
        left=(datetime.fromisoformat(operation['expiresAt'].replace('Z','+00:00'))-datetime.now(timezone.utc)).total_seconds()
        if not 0<left<=7200:raise ValueError()
    except Exception:raise Refusal('expiry')
    if not re.fullmatch(r'[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}',a.invocation):raise Refusal('invocation')
    base='/tmp/waka-embedding-cutover-'+('intent-' if mode=='C1' else 'read-')+a.approved_operation_sha
    if any(os.path.lexists(base+s) for s in ['.once','.pending','.private.json']):raise Refusal('once')
    if os.environ.get('AWS_REGION')!='us-east-1' or os.environ.get('AWS_DEFAULT_REGION')!='us-east-1':raise Refusal('native_region')
    node=subprocess.check_output(['node','--version'],text=True,timeout=3).strip()
    if not re.fullmatch(r'v20\.\d+\.\d+',node):raise Refusal('node_version')
    pre=subprocess.run(['node',a.bundle,'--validate-operation','--approved-sha',a.approved_bundle_sha],input=json.dumps({'operation':operation}),capture_output=True,text=True,timeout=3)
    try:check=json.loads(pre.stdout)
    except Exception:raise Refusal('schema_preflight')
    if pre.returncode or set(check)!={'passed','mode','operationSha256','intentSha256','operationKind'} or check.get('passed') is not True or check.get('mode')!='preflight' or check.get('operationSha256')!=a.approved_operation_sha or check.get('operationKind')!=mode or not re.fullmatch(r'[a-f0-9]{64}',check.get('intentSha256','')):raise Refusal('schema_preflight')
    identity=aws(['sts','get-caller-identity','--region','us-west-2','--query','{account:Account}','--output','json'])
    if identity.get('account')!=t['account']:raise Refusal('account')
    projection='{arn:FunctionArn,app:Environment.Variables.SST_RESOURCE_App,stage:Environment.Variables.WAKA_STAGE,db:Environment.Variables.DB_CONNECTION_URL}'
    runtime=aws(['lambda','get-function-configuration','--region','us-west-2','--function-name',t['worker'],'--query',projection,'--output','json'])
    try:app=json.loads(runtime.get('app',''))
    except Exception:raise Refusal('app')
    if runtime.get('arn')!=t['arn'] or runtime.get('stage')!=t['stage'] or app.get('name')!='waka' or app.get('stage')!=t['stage']:raise Refusal('runtime')
    uri=runtime.get('db')
    if not isinstance(uri,str) or digest(uri.encode())!=t['db']:raise Refusal('independent_fingerprint')
    u=urlparse(uri);tls=(parse_qs(u.query).get('sslmode') or parse_qs(u.query).get('ssl') or ['require'])[0]
    if u.scheme not in ['postgres','postgresql'] or not u.username or not u.password or not u.hostname or not u.hostname.endswith('.neon.tech') or 'us-east-1' not in u.hostname or '-pooler' not in u.hostname or tls in ['disable','false']:raise Refusal('topology')
    if a.target=='production' and mode=='C1':
        # Separate typed confirmation, after attestation and before the child.
        # The expiry re-check below still follows the human's answer.
        confirm([f"PRODUCTION C1. Attested {identity_string(t)}; DB fingerprint matches the reviewed production pin.",
                 f"Operation {a.approved_operation_sha[:12]}: atomically activates Embedding2 ({operation.get('thresholdPolicy')}) for {len(operation.get('profiles',[]))} profile(s) of one account, mode {operation.get('mode')}.",
                 "Zero provider calls. After activation, ordinary metered indexing/derivation resumes for these profiles.",
                 "Never rerun C1 after an unknown outcome: reconcile with a C1_reconcile read operation instead."],f"C1 production {a.approved_operation_sha[:12]}")
    if (datetime.fromisoformat(operation['expiresAt'].replace('Z','+00:00'))-datetime.now(timezone.utc)).total_seconds()<=6:raise Refusal('expiry')
    payload={'operation':operation,'operationSha256':a.approved_operation_sha,'invocationId':a.invocation,'dbUrl':uri,'attestation':{'accountId':t['account'],'stage':t['stage'],'workerArn':t['arn'],'appName':'waka','appStage':t['stage'],'executionRegion':'us-east-1','runtimeConfigurationRegion':'us-west-2'}}
    env={k:v for k,v in os.environ.items() if k in ['PATH','LANG','LC_ALL','TZ','AWS_REGION','AWS_DEFAULT_REGION']};env['WAKA_BACKGROUND_JOB_AUTODRAIN']='0'
    # Hard dedicated-child boundary. A stalled JS process is killed by6s;
    # PG17's5s transaction deadline independently bounds SQL-held locks.
    sql_may_have_started=True
    r,child_deadline=run_cutover_child(['node',a.bundle,'--execute-reviewed','--approved-sha',a.approved_bundle_sha],input=json.dumps(payload),env=env)
    child_exit=r.returncode
    payload.clear();runtime.clear();uri=None
    if child_deadline:raise Refusal('deadline')
    receipt=receipt_acceptance(r,mode,a.approved_operation_sha,a.approved_bundle_sha,check['intentSha256'])
    receipt.update(childExit=child_exit,childDeadlineReached=child_deadline)
    print(json.dumps(receipt,separators=(',',':')));return 0

sql_may_have_started=False
child_exit=None
child_deadline=False
if __name__=='__main__':
    try:sys.exit(main())
    except Refusal as e:code=e.code
    except subprocess.TimeoutExpired:code='deadline'
    except Exception:code='operator_refused'
    print(json.dumps({'passed':False,'code':code,'sqlMayHaveStarted':sql_may_have_started,'childExit':child_exit,'childDeadlineReached':child_deadline,'outcome':'unknown' if sql_may_have_started else 'not_started','activationReplayAuthorized':False}));sys.exit(1)
