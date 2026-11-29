"""Offline seams only. Actual JS schema/bundle tests live in the API CLI suite.
No AWS/DB/provider/credential read; URI fingerprint substitution is explicit.
"""
import importlib.util,io,json,os,subprocess,tempfile,unittest
from pathlib import Path
from contextlib import redirect_stdout
from unittest.mock import patch
spec=importlib.util.spec_from_file_location('cutover_operator',Path(__file__).with_name('cutover_operator.py'));op=importlib.util.module_from_spec(spec);spec.loader.exec_module(op)
# Receipt files go to a private temp folder, never the real ~/receipts.
import atexit as _atexit, shutil as _shutil, tempfile as _tempfile
op.common.RECEIPTS_DIR=_tempfile.mkdtemp(prefix='waka-test-receipts-');_atexit.register(_shutil.rmtree,op.common.RECEIPTS_DIR,True)
URI='postgresql://synthetic:PRIVATE_SENTINEL@ep-test-pooler.us-east-1.aws.neon.tech/test?sslmode=require'
class OperatorTest(unittest.TestCase):
 def setup_call(self,d,mode='C1'):
  p=Path(d);bundle=p/'bundle.mjs';bundle.write_text('offline only')
  intent={'version':'embedding-cutover-v1','approvedDbSha256':op.EXPECTED_DB_SHA,'expiresAt':'2099-01-01T00:00:00Z'}
  operation=intent if mode=='C1' else {'version':'embedding-cutover-read-v1','intent':{**intent,'expiresAt':'2020-01-01T00:00:00Z'},'intentSha256':'c'*64,'approvedDbSha256':op.EXPECTED_DB_SHA,'expiresAt':intent['expiresAt'],'maxDurationMs':5000}
  # New test-only window, not a real operation binding/expiry refresh.
  from datetime import datetime,timedelta,timezone
  operation['expiresAt']=(datetime.now(timezone.utc)+timedelta(hours=1)).isoformat()
  file=p/'operation.json';file.write_text(json.dumps(operation,separators=(',',':')));file.chmod(0o600)
  sha=op.common.digest(file.read_bytes());bs=op.common.digest(bundle.read_bytes())
  args=['operator','--execute-reviewed','--bundle',str(bundle),'--operation',str(file),'--invocation','12345678-1234-4234-8234-123456789012','--approved-bundle-sha',bs,'--approved-operation-sha',sha,'--approved-operator-sha',op.common.digest(Path(op.__file__).read_bytes())]
  pre={'passed':True,'mode':'preflight','operationSha256':sha,'intentSha256':'c'*64,'operationKind':mode}
  runtime={'arn':op.ARN,'app':json.dumps({'name':'waka','stage':'development'}),'stage':'development','db':URI}
  receipt={'passed':True,'mode':mode,'executionRegion':'us-east-1','runtimeConfigurationRegion':'us-west-2','bundleSha256':bs,'operationSha256':sha,'intentSha256':'c'*64,'profiles':1,'outcome':'activated' if mode=='C1' else 'before_or_in_flight','providerCalls':0,'memoryTextMutations':0,'currentCoverageProven':False,'billingProven':False,'activationReplayAuthorized':False,'privateMetadataSha256':'a'*64,'privateMetadataBytes':300,'privateMetadataMode':'0600'}
  return args,pre,runtime,receipt
 def test_bad_source_before_any_tool(self):
  with tempfile.TemporaryDirectory() as d:
   args,*_=self.setup_call(d);args[-1]='0'*64
   with patch.object(op.sys,'argv',args),patch.object(op.subprocess,'check_output') as tool,patch.object(op.common,'aws') as aws:
    with self.assertRaises(op.Refusal):op.main()
    tool.assert_not_called();aws.assert_not_called()
 def test_schema_failure_before_aws(self):
  with tempfile.TemporaryDirectory() as d:
   args,*_=self.setup_call(d)
   with patch.object(op.sys,'argv',args),patch.dict(os.environ,{'AWS_REGION':'us-east-1','AWS_DEFAULT_REGION':'us-east-1'}),patch.object(op.subprocess,'check_output',return_value='v20.20.2'),patch.object(op.subprocess,'run',return_value=subprocess.CompletedProcess([],1,'{}','PRIVATE_ERROR')),patch.object(op.common,'aws') as aws:
    with self.assertRaises(op.Refusal) as r:op.main()
    self.assertEqual(r.exception.code,'schema_preflight');aws.assert_not_called()
 def test_native_region_refuses_without_tools(self):
  with tempfile.TemporaryDirectory() as d:
   args,*_=self.setup_call(d)
   with patch.object(op.sys,'argv',args),patch.dict(os.environ,{'AWS_REGION':'us-west-2','AWS_DEFAULT_REGION':'us-west-2'}),patch.object(op.subprocess,'check_output') as tool:
    with self.assertRaises(op.Refusal) as r:op.main()
    self.assertEqual(r.exception.code,'native_region');tool.assert_not_called()
 def test_independent_mismatch_refuses_before_sql_child(self):
  with tempfile.TemporaryDirectory() as d:
   args,pre,runtime,_=self.setup_call(d)
   with patch.object(op.sys,'argv',args),patch.dict(os.environ,{'AWS_REGION':'us-east-1','AWS_DEFAULT_REGION':'us-east-1'}),patch.object(op.subprocess,'check_output',return_value='v20.20.2'),patch.object(op.subprocess,'run',return_value=subprocess.CompletedProcess([],0,json.dumps(pre),'')) as run,patch.object(op.common,'aws',side_effect=[{'account':op.ACCOUNT},runtime]):
    with self.assertRaises(op.Refusal) as r:op.main()
    self.assertEqual(r.exception.code,'independent_fingerprint');self.assertEqual(run.call_count,1)
 def test_success_and_read_are_keyless_no_wake_and_have_six_second_child_cap(self):
  for mode in ['C1','C1_reconcile']:
   with self.subTest(mode=mode),tempfile.TemporaryDirectory() as d:
    args,pre,runtime,receipt=self.setup_call(d,mode);real=op.common.digest;events=[]
    def digest(b):return op.EXPECTED_DB_SHA if b==URI.encode() else real(b)
    def run(argv,**kw):
     events.append('preflight' if '--validate-operation' in argv else 'sql_child')
     if '--validate-operation' in argv:return subprocess.CompletedProcess(argv,0,json.dumps(pre),'')
     self.assertEqual(kw['env']['WAKA_BACKGROUND_JOB_AUTODRAIN'],'0');self.assertFalse(any('KEY' in k or k in ['AWS_ACCESS_KEY_ID','AWS_SECRET_ACCESS_KEY'] for k in kw['env']));self.assertNotIn(URI,argv);self.assertEqual(json.loads(kw['input'])['attestation']['runtimeConfigurationRegion'],'us-west-2');return subprocess.CompletedProcess(argv,0,json.dumps(receipt),'PRIVATE_DISCARDED_STDERR')
    def aws(argv):
     self.assertIn('us-west-2',argv);events.append(argv[0]);self.assertNotIn('KEY',' '.join(argv));return {'account':op.ACCOUNT} if argv[0]=='sts' else runtime
    with patch.object(op.sys,'argv',args),patch.dict(os.environ,{'AWS_REGION':'us-east-1','AWS_DEFAULT_REGION':'us-east-1','OPENROUTER_API_KEY':'PRIVATE_KEY'}),patch.object(op.subprocess,'check_output',return_value='v20.20.2'),patch.object(op.subprocess,'run',side_effect=run),patch.object(op,'run_cutover_child',side_effect=lambda argv,**kw:(run(argv,**kw),False)),patch.object(op.common,'aws',side_effect=aws),patch.object(op.common,'digest',side_effect=digest):
     out=io.StringIO()
     with redirect_stdout(out):self.assertEqual(op.main(),0)
     self.assertEqual(events,['preflight','sts','lambda','sql_child']);self.assertNotIn('PRIVATE',out.getvalue());self.assertNotIn(URI,out.getvalue())
 def test_hard_timeout_preserves_actual_owned_child_exit_without_retry(self):
  from unittest.mock import MagicMock
  child=MagicMock();child.returncode=-9;child.poll.return_value=None;child.communicate.side_effect=[subprocess.TimeoutExpired(['node'],6)];child.wait.return_value=None
  op.common.RECEIPT['path']=None
  with patch.object(op.subprocess,'Popen',return_value=child) as popen:
   result,timed=op.run_cutover_child(['node','fixed-reviewed-bundle'],input='PRIVATE_STDIN',env={})
   self.assertTrue(timed);self.assertEqual(result.returncode,-9);child.kill.assert_called_once();child.wait.assert_called_once();self.assertEqual(child.communicate.call_args.kwargs['timeout'],6);popen.assert_called_once()
   self.assertTrue(popen.call_args.kwargs['start_new_session'])  # terminal signals never reach it
  import signal
  for n in ['SIGINT','SIGTERM','SIGHUP']:signal.signal(getattr(signal,n),signal.SIG_DFL)
  op.common.STATE.update(childStarted=False,child=None)
 def test_nonzero_or_missing_child_receipt_is_unknown_even_with_success_shaped_stdout(self):
  with tempfile.TemporaryDirectory() as d:
   _,pre,_,r=self.setup_call(d)
   for result in [subprocess.CompletedProcess([],1,json.dumps(r),'PRIVATE_FATAL'),subprocess.CompletedProcess([],0,'','PRIVATE_FATAL')]:
    with self.assertRaises(op.Refusal) as c:op.receipt_acceptance(result,'C1',pre['operationSha256'],r['bundleSha256'],pre['intentSha256'])
    self.assertEqual(c.exception.code,'child_unknown')
 def test_reconcile_receipt_accepts_moved_not_activated(self):
  with tempfile.TemporaryDirectory() as d:
   _,pre,_,r=self.setup_call(d,'C1_reconcile')
   for outcome in ['after','before_or_in_flight','moved_not_activated','hold']:
    self.assertEqual(op.receipt_acceptance(subprocess.CompletedProcess([],0,json.dumps({**r,'outcome':outcome}),''),'C1_reconcile',pre['operationSha256'],r['bundleSha256'],pre['intentSha256'])['outcome'],outcome)
 def test_no_unknown_receipt_fields_or_false_billing_coverage_claims(self):
  with tempfile.TemporaryDirectory() as d:
   _,pre,_,r=self.setup_call(d)
   for extra in [{'billingProven':True},{'currentCoverageProven':True},{'activationReplayAuthorized':True},{'privateRaw':'PRIVATE_WORDS'},{'mode':'C1_reconcile'}]:
    with self.assertRaises(op.Refusal):op.receipt_acceptance(subprocess.CompletedProcess([],0,json.dumps({**r,**extra}),''),'C1',pre['operationSha256'],r['bundleSha256'],pre['intentSha256'])
class ProductionTarget(unittest.TestCase):
 IDENTITY='production:182498323408:waka-production-BackgroundWorkerFunction-bantheuk'
 URI='postgresql://synthetic:PRIVATE_SENTINEL@ep-prod-pooler.us-east-1.aws.neon.tech/test?sslmode=require'
 def call(self,mode='C1',identity=IDENTITY,pin=True,answer=None,runtime_change=None,operation_sha=None,target='production'):
  import hashlib
  from datetime import datetime,timedelta,timezone
  prod=op.TARGETS['production'];pinned=hashlib.sha256(self.URI.encode()).hexdigest()
  with tempfile.TemporaryDirectory() as d,patch.dict(prod,{'db':pinned if pin else ''}):
   p=Path(d);bundle=p/'bundle.mjs';bundle.write_text('offline only')
   intent={'version':'embedding-cutover-v1','mode':'covered','profiles':[{'id':'PRIVATE_PROFILE'}],'thresholdPolicy':'embedding2.dev-candidates.v1','approvedDbSha256':operation_sha or pinned,'expiresAt':(datetime.now(timezone.utc)+timedelta(hours=1)).isoformat()}
   operation=intent if mode=='C1' else {'version':'embedding-cutover-read-v1','intent':intent,'intentSha256':'c'*64,'approvedDbSha256':operation_sha or pinned,'expiresAt':intent['expiresAt'],'maxDurationMs':5000}
   file=p/'operation.json';file.write_text(json.dumps(operation,separators=(',',':')));file.chmod(0o600)
   sha=op.common.digest(file.read_bytes());bs=op.common.digest(bundle.read_bytes())
   args=['operator','--execute-reviewed','--bundle',str(bundle),'--operation',str(file),'--invocation','12345678-1234-4234-8234-123456789012','--approved-bundle-sha',bs,'--approved-operation-sha',sha,'--approved-operator-sha',op.common.digest(Path(op.__file__).read_bytes()),'--target',target]+([] if identity is None else ['--expect-identity',identity])
   pre={'passed':True,'mode':'preflight','operationSha256':sha,'intentSha256':'c'*64,'operationKind':mode}
   receipt={'passed':True,'mode':mode,'executionRegion':'us-east-1','runtimeConfigurationRegion':'us-west-2','bundleSha256':bs,'operationSha256':sha,'intentSha256':'c'*64,'profiles':1,'outcome':'activated' if mode=='C1' else 'after','providerCalls':0,'memoryTextMutations':0,'currentCoverageProven':False,'billingProven':False,'activationReplayAuthorized':False,'privateMetadataSha256':'a'*64,'privateMetadataBytes':300,'privateMetadataMode':'0600'}
   runtime={'arn':prod['arn'],'app':json.dumps({'name':'waka','stage':'production'}),'stage':'production','db':self.URI,**(runtime_change or {})};events=[];children=[]
   def run(argv,**kw):events.append('preflight');return subprocess.CompletedProcess(argv,0,json.dumps(pre),'')
   def child(argv,**kw):events.append('sql_child');children.append(json.loads(kw['input']));return subprocess.CompletedProcess(argv,0,json.dumps(receipt),''),False
   def aws(argv):
    events.append(argv[0])
    if argv[0]=='lambda':self.assertEqual(argv[argv.index('--function-name')+1],'waka-production-BackgroundWorkerFunction-bantheuk')
    return {'account':'182498323408'} if argv[0]=='sts' else runtime
   phrase=f'C1 production {sha[:12]}';err=io.StringIO()
   confirmation=patch.object(op.common,'read_confirmation',side_effect=(lambda:phrase if answer is True else answer) if isinstance(answer,(bool,str)) else op.Refusal('confirmation_required'))
   with patch.object(op.sys,'argv',args),patch.dict(os.environ,{'AWS_REGION':'us-east-1','AWS_DEFAULT_REGION':'us-east-1'}),patch.object(op.subprocess,'check_output',return_value='v20.20.2'),patch.object(op.subprocess,'run',side_effect=run),patch.object(op,'run_cutover_child',side_effect=child),patch.object(op.common,'aws',side_effect=aws),confirmation as asked,patch.object(op.sys,'stderr',err):
    out=io.StringIO()
    with redirect_stdout(out):
     try:code,refusal=op.main(),None
     except op.Refusal as e:code,refusal=None,e.code
   for text in [out.getvalue(),err.getvalue()]:self.assertNotIn('PRIVATE',text)
   return {'code':code,'refusal':refusal,'events':events,'children':children,'asked':asked.call_count,'stderr':err.getvalue(),'out':out.getvalue(),'sqlMayHaveStarted':op.sql_may_have_started}
 def test_unpinned_or_unidentified_production_refuses_before_any_tool(self):
  self.assertRegex(op.TARGETS['production']['db'],r'^(|[a-f0-9]{64})$')
  r=self.call(pin=False);self.assertEqual(r['refusal'],'production_unpinned');self.assertEqual(r['events'],[])
  for identity in [None,'',self.IDENTITY+'x','development:182498323408:waka-development-BackgroundWorkerFunction-xxbrbmcx']:
   r=self.call(identity=identity);self.assertEqual(r['refusal'],'production_identity');self.assertEqual(r['events'],[])
 def test_development_fingerprint_cannot_be_used_for_production(self):
  r=self.call(operation_sha=op.EXPECTED_DB_SHA);self.assertEqual(r['refusal'],'operation');self.assertEqual(r['events'],[])
 def test_c1_needs_typed_confirmation_after_attestation_and_before_sql_child(self):
  missing=self.call();self.assertEqual(missing['refusal'],'confirmation_required');self.assertEqual(missing['events'],['preflight','sts','lambda']);self.assertFalse(missing['sqlMayHaveStarted'])
  wrong=self.call(answer='C1 production');self.assertEqual(wrong['refusal'],'confirmation_refused');self.assertEqual(wrong['children'],[])
  ok=self.call(answer=True);self.assertEqual(ok['code'],0);self.assertEqual(ok['events'],['preflight','sts','lambda','sql_child'])
  self.assertIn('PRODUCTION C1',ok['stderr']);self.assertIn('Never rerun C1',ok['stderr'])
  self.assertEqual(set(ok['children'][0]['confirmation']),{'phrase','invocationId','confirmedAt','nonce'});self.assertEqual(ok['children'][0]['confirmation']['invocationId'],'12345678-1234-4234-8234-123456789012');self.assertEqual(ok['children'][0]['confirmation']['phrase'][:14],'C1 production ')
  self.assertEqual(ok['children'][0]['attestation'],{'accountId':'182498323408','stage':'production','workerArn':op.TARGETS['production']['arn'],'appName':'waka','appStage':'production','executionRegion':'us-east-1','runtimeConfigurationRegion':'us-west-2'})
 def test_read_reconcile_is_not_a_mutation_and_never_asks(self):
  r=self.call('C1_reconcile');self.assertEqual(r['code'],0);self.assertEqual(r['asked'],0);self.assertNotIn('confirmation',r['children'][0])
 def test_development_target_refuses_a_production_pinned_operation(self):
  r=self.call(identity=None,target='development');self.assertEqual(r['refusal'],'operation');self.assertEqual(r['events'],[])
 def test_unknown_child_outcome_prints_reconcile_recovery_never_rerun(self):
  # Run the real entry point so the top-level failure shape is exercised.
  import hashlib
  from datetime import datetime,timedelta,timezone
  with tempfile.TemporaryDirectory() as d:
   p=Path(d);bundle=p/'bundle.mjs';bundle.write_text('offline only')
   intent={'version':'embedding-cutover-v1','approvedDbSha256':op.EXPECTED_DB_SHA,'expiresAt':(datetime.now(timezone.utc)+timedelta(hours=1)).isoformat()}
   file=p/'operation.json';file.write_text(json.dumps(intent,separators=(',',':')));file.chmod(0o600)
   pre={'passed':True,'mode':'preflight','operationSha256':op.common.digest(file.read_bytes()),'intentSha256':'c'*64,'operationKind':'C1'}
   args=['operator','--execute-reviewed','--bundle',str(bundle),'--operation',str(file),'--invocation','12345678-1234-4234-8234-123456789012','--approved-bundle-sha',op.common.digest(bundle.read_bytes()),'--approved-operation-sha',pre['operationSha256'],'--approved-operator-sha',op.common.digest(Path(op.__file__).read_bytes())]
   runtime={'arn':op.ARN,'app':json.dumps({'name':'waka','stage':'development'}),'stage':'development','db':URI};real=op.common.digest
   with patch.object(op.sys,'argv',args),patch.dict(os.environ,{'AWS_REGION':'us-east-1','AWS_DEFAULT_REGION':'us-east-1'}),patch.object(op.subprocess,'check_output',return_value='v20.20.2'),patch.object(op.subprocess,'run',return_value=subprocess.CompletedProcess([],0,json.dumps(pre),'')),patch.object(op,'run_cutover_child',return_value=(subprocess.CompletedProcess([],1,'','PRIVATE'),False)),patch.object(op.common,'aws',side_effect=[{'account':op.ACCOUNT},runtime]),patch.object(op.common,'digest',side_effect=lambda b:op.EXPECTED_DB_SHA if b==URI.encode() else real(b)):
    with self.assertRaises(op.Refusal) as c:op.main()
    self.assertEqual(c.exception.code,'child_unknown');self.assertTrue(op.sql_may_have_started)
    self.assertIn('never rerun C1',op.common.failure_after_spawn(op.MODE[0])['recovery'])
 def test_production_refuses_development_runtime_or_other_db_before_child(self):
  for change in [{'stage':'development'},{'app':json.dumps({'name':'waka','stage':'development'})},{'arn':op.ARN},{'db':self.URI.replace('ep-prod','ep-other')}]:
   r=self.call(answer=True,runtime_change=change);self.assertIsNotNone(r['refusal']);self.assertEqual(r['children'],[]);self.assertEqual(r['asked'],0)
 def test_development_default_never_asks(self):
  with patch.object(op.common,'read_confirmation') as asked:
   t=OperatorTest('test_success_and_read_are_keyless_no_wake_and_have_six_second_child_cap');t.test_success_and_read_are_keyless_no_wake_and_have_six_second_child_cap();asked.assert_not_called()
class DefiniteRefusal(unittest.TestCase):
 SHA='e'*64
 def receipt(self,**change):
  v={'passed':False,'mode':'C1','phase':'sql','code':'stale','operationSha256':self.SHA,'sqlMayHaveStarted':True,'transactionTimeoutObserved':False,'outcome':'refused_before_commit','providerCalls':0,'memoryTextMutations':0,'activationReplayAuthorized':False};v.update(change);return json.dumps(v)
 def test_accepts_only_closed_receipts_that_prove_nothing_committed(self):
  f=op.common.definite_c1_refusal
  self.assertEqual(f(1,False,self.receipt(),'C1',self.SHA)['outcome'],'refused_before_commit')
  self.assertEqual(f(1,False,self.receipt(phase='target',code='identity',sqlMayHaveStarted=False,outcome='not_started'),'C1',self.SHA)['outcome'],'not_started')
  for bad in [self.receipt(outcome='unknown'),self.receipt(transactionTimeoutObserved=True),self.receipt(code='operation_refused'),self.receipt(phase='private_report'),self.receipt(operationSha256='f'*64),
              self.receipt(outcome='not_started'),self.receipt(phase='sql',sqlMayHaveStarted=False,outcome='not_started'),self.receipt(extra=1),self.receipt(mode='C1_reconcile'),'not json']:
   self.assertIsNone(f(1,False,bad,'C1',self.SHA),bad)
  self.assertIsNone(f(1,True,self.receipt(),'C1',self.SHA));self.assertIsNone(f(0,False,self.receipt(),'C1',self.SHA));self.assertIsNone(f(1,False,self.receipt(),'C1_reconcile',self.SHA))
 def test_wrapper_reports_a_definite_refusal_as_not_activated(self):
  t=ProductionTarget()
  with patch.object(op.common,'definite_c1_refusal',return_value={'code':'stale','phase':'sql','sqlMayHaveStarted':True,'outcome':'refused_before_commit'}):
   r=t.call(answer=True)
  self.assertEqual(r['code'],1);self.assertFalse(r['sqlMayHaveStarted'])
 def test_stale_refusal_sends_the_operator_to_reconcile_first(self):
  t=ProductionTarget()
  for code,words in [('stale','C1_reconcile read for this intent before anything else'),('busy','committed nothing (refused before COMMIT)')]:
   with patch.object(op.common,'definite_c1_refusal',return_value={'code':code,'phase':'sql','sqlMayHaveStarted':True,'outcome':'refused_before_commit'}):
    r=t.call(answer=True)
   v=json.loads(r['out'].strip().splitlines()[-1]);self.assertIn(words,v['recovery']);self.assertNotIn('nothing was activated',v['recovery'])
if __name__=='__main__':unittest.main()
