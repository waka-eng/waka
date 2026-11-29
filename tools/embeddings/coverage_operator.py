"""Prepared keyless C0 only. No live-read authority is conferred by this file.
Development by default; production only with --target production and the
exact typed --expect-identity (read only, so no mutation confirmation).
AWS service returns full configuration to CLI; --query narrows CLI stdout.
Independent historical target fingerprint is checked before any SQL.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import types

COMMON_SHA='7e0004ec593688167860722dcc3fdea15c8ec8d9b2a93d5a5e29650c8ddfcfb7'
def _load_common():
    # Execute only the shared table/gate bytes this hashed wrapper pins.
    path=Path(__file__).with_name('operator_common.py')
    try:
        raw=path.read_bytes()
        if hashlib.sha256(raw).hexdigest()!=COMMON_SHA:raise ValueError()
        module=types.ModuleType('waka_embedding_operator_common');module.__file__=str(path)
        exec(compile(raw,str(path),'exec'),module.__dict__);return module
    except Exception as error:
        # A shared module that loaded but refused its own table stays visible.
        code=error.code if type(error).__name__=='Refusal' and getattr(error,'code',None)=='targets_guard' else 'common_guard'
        print(json.dumps({'passed':False,'code':code,'automaticRetryAuthorized':False}));sys.exit(1)
common=_load_common()
Refusal=common.Refusal
TARGETS=common.TARGETS
# Historical development names, kept for callers/tests; values come from the table.
ACCOUNT=TARGETS['development']['account']
WORKER=TARGETS['development']['worker']
ARN=TARGETS['development']['arn']
EXPECTED_DB_SHA=TARGETS['development']['db']
CHILD_STARTED=False


def main():
    global CHILD_STARTED
    CHILD_STARTED=False
    p=argparse.ArgumentParser(description='Keyless C0 current embedding coverage, read only')
    p.add_argument('--execute-reviewed',action='store_true')
    for name in ['bundle','manifest','invocation','approved-bundle-sha','approved-manifest-sha','approved-operator-sha']:p.add_argument('--'+name,required=True)
    p.add_argument('--target',default='development');p.add_argument('--expect-identity')
    a=p.parse_args()
    if not a.execute_reviewed:raise Refusal('explicit_execution_required')
    if any(not re.fullmatch(r'[a-f0-9]{64}',v) for v in [a.approved_bundle_sha,a.approved_manifest_sha,a.approved_operator_sha]):raise Refusal('approval_hash')
    if common.digest(Path(__file__).read_bytes())!=a.approved_operator_sha:raise Refusal('source_guard')
    # Read and verify the bundle once; only that private copy ever runs.
    with common.verified_bundle(a.bundle,a.approved_bundle_sha) as bundle:return run_verified(a,bundle)
def run_verified(a,bundle):
    global CHILD_STARTED
    m=common.read_private_json(a.manifest,16384,a.approved_manifest_sha,'manifest')
    t=common.select_target(a.target,a.expect_identity)
    if m.get('version')!='embedding-coverage-v1' or not common.fingerprint_matches(t,m.get('approvedDbSha256')):raise Refusal('manifest')
    try:
        remaining=common.seconds_left(m['expiresAt'])
        if not 0<remaining<=86400:raise ValueError()
    except Exception:raise Refusal('expiry')
    if not re.fullmatch(r'[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}',a.invocation):raise Refusal('invocation')
    base='/tmp/waka-embedding-coverage-'+a.approved_manifest_sha+'-'+a.invocation
    if any(os.path.lexists(base+s) for s in ['.once','.pending','.private.json']):raise Refusal('once')
    # Native east execution is distinct from the west runtime being attested.
    # Never rewrite/spoof a west shell into east: inventory must agree first.
    if os.environ.get('AWS_REGION')!='us-east-1' or os.environ.get('AWS_DEFAULT_REGION')!='us-east-1':raise Refusal('native_region')
    node=subprocess.check_output(['node','--version'],text=True,timeout=3).strip()
    if not re.fullmatch(r'v20\.\d+\.\d+',node):raise Refusal('node_version')
    runtime=common.attest_worker(t);uri=runtime['db']
    payload={'manifest':m,'manifestSha256':a.approved_manifest_sha,'invocationId':a.invocation,'dbUrl':uri,'attestation':common.attestation(t,regions=True)}
    env={k:v for k,v in os.environ.items() if k in ['PATH','LANG','LC_ALL','TZ','AWS_REGION','AWS_DEFAULT_REGION']};env['WAKA_BACKGROUND_JOB_AUTODRAIN']='0'
    if common.seconds_left(m['expiresAt'])<=1:raise Refusal('expiry')
    CHILD_STARTED=True
    # Read only, but still never killed: it ends on its own <=60 s budget.
    r,child=common.run_child(['node',bundle,'--execute-reviewed','--approved-sha',a.approved_bundle_sha],input=json.dumps(payload),env=env,deadline=70,hard_kill=False)
    if r is None:raise Refusal('abandoned_child_may_still_run' if child['abandoned'] else 'child_deadline_child_may_still_run')
    payload.clear();runtime.clear();uri=None
    if len(r.stdout.encode())>16384:raise Refusal('receipt_size')
    receipt=json.loads(r.stdout)
    if not isinstance(receipt,dict) or type(receipt.get('passed')) is not bool or receipt.get('mode')!='C0':raise Refusal('receipt')
    if receipt['passed']:
        if r.returncode!=0 or set(receipt)!={'passed','mode','executionRegion','runtimeConfigurationRegion','bundleSha256','manifestSha256','report','privateMetadataSha256','privateMetadataBytes','privateMetadataMode','automaticRetryAuthorized'} or receipt['bundleSha256']!=a.approved_bundle_sha or receipt['manifestSha256']!=a.approved_manifest_sha or receipt['executionRegion']!='us-east-1' or receipt['runtimeConfigurationRegion']!='us-west-2':raise Refusal('receipt_identity')
        report=receipt['report']
        if not isinstance(report,dict) or set(report)!={'snapshotAt','complete','counts','unresolvedAttempts','reconciliation','measurements','providerCalls','memoryMutations','providerOutcomeProven','invoiceProven','activationAuthorized'}:raise Refusal('report')
        if type(report['complete']) is not bool or not isinstance(report['snapshotAt'],str) or not re.fullmatch(r'[0-9TZ.:+ -]{20,40}',report['snapshotAt']):raise Refusal('report')
        expected_counts={'profiles','domainCells','eligibleCells','ineligibleCells','currentCells','missingWork','pendingWork','invalidWork','missingVector','wrongHash','invalidGeometry','unexpectedVector','missingGeneration'}
        expected_measurements={'applicationStatements','reservedControlStatements','statementBudgetUnits','fieldPayloadBytes','rowsRead','elapsedMs'}
        for field,keys in [('counts',expected_counts),('measurements',expected_measurements)]:
            if not isinstance(report[field],dict) or set(report[field])!=keys or any(type(v) not in [int,float] or not 0<=v<1e12 for v in report[field].values()):raise Refusal('report_numbers')
        if any(report[k]!=0 or type(report[k]) is not int for k in ['providerCalls','memoryMutations']) or any(report[k] is not False for k in ['providerOutcomeProven','invoiceProven','activationAuthorized']):raise Refusal('report_effects')
        unresolved=report['unresolvedAttempts']
        if not isinstance(unresolved,dict) or set(unresolved)!={'reserved','received','unknown','total','resolutionRequired'} or any(type(unresolved[k]) is not int or not 0<=unresolved[k]<=1000 for k in ['reserved','received','unknown','total']) or type(unresolved['resolutionRequired']) is not bool or unresolved['total']!=unresolved['reserved']+unresolved['received']+unresolved['unknown'] or unresolved['resolutionRequired']!=(unresolved['total']>0):raise Refusal('report_unresolved')
        reconciliation=report['reconciliation']
        if reconciliation is not None:
            keys={'found','attempts','formattedBytes','reserved','received','unknown','committed','stale','httpFailed','http429','http4xx','http5xx','providerOutcomeProven','invoiceProven'}
            if not isinstance(reconciliation,dict) or set(reconciliation)!=keys or type(reconciliation['found']) is not bool or not isinstance(reconciliation['formattedBytes'],str) or not re.fullmatch(r'\d{1,20}',reconciliation['formattedBytes']) or any(reconciliation[k] is not False for k in ['providerOutcomeProven','invoiceProven']):raise Refusal('report_attempts')
            if any(type(reconciliation[k]) is not int or not 0<=reconciliation[k]<=1000 for k in keys-{'found','formattedBytes','providerOutcomeProven','invoiceProven'}):raise Refusal('report_attempts')
        if not re.fullmatch(r'[a-f0-9]{64}',receipt['privateMetadataSha256']) or type(receipt['privateMetadataBytes']) is not int or not 0<receipt['privateMetadataBytes']<=16384 or receipt['privateMetadataMode']!='0600' or receipt['automaticRetryAuthorized'] is not False:raise Refusal('private_report')
    else:
        if set(receipt)!={'passed','mode','executionRegion','runtimeConfigurationRegion','phase','code','sqlMayHaveStarted','memoryMutations','providerCalls','automaticRetryAuthorized'} or receipt['executionRegion'] not in [None,'us-east-1'] or receipt['runtimeConfigurationRegion'] not in [None,'us-west-2'] or (receipt['executionRegion'] is None)!=(receipt['runtimeConfigurationRegion'] is None) or receipt['phase'] not in ['approval','input','target','once','C0','private_report'] or receipt['code'] not in ['identity','scope','policy','foreign_manifest','domain_limit','source_limit','byte_limit','statement_limit','deadline','ledger_limit','read_bound','database_read','read_refused','statement_timeout','lock_timeout','readonly_violation','schema_mismatch','already_attempted'] or type(receipt['sqlMayHaveStarted']) is not bool or receipt['memoryMutations']!=0 or receipt['providerCalls']!=0 or receipt['automaticRetryAuthorized'] is not False:raise Refusal('failure_report')
    if not receipt['passed'] or r.returncode:receipt={**receipt,**common.failure_after_spawn('C0')}
    if child['signals']:receipt={**receipt,'signalsDuringChild':child['signals']}
    print(json.dumps(receipt,separators=(',',':')));return r.returncode

def failure(code):
    body={'passed':False,'code':code,'automaticRetryAuthorized':False}
    if CHILD_STARTED:body.update(common.failure_after_spawn('C0'))
    return body
if __name__=='__main__':
    common.install_interrupt_handlers()
    try:sys.exit(main())
    except common.Interrupted:print(json.dumps(failure('interrupted')));sys.exit(1)
    except Refusal as e:print(json.dumps(failure(e.code)));sys.exit(1)
    except subprocess.TimeoutExpired:print(json.dumps(failure('deadline')));sys.exit(1)
    except Exception:print(json.dumps(failure('operator_refused')));sys.exit(1)
