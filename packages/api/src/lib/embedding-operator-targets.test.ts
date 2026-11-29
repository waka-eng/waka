/** WHAT THIS MOCKS, AND WHY (gate G6): nothing. Pure identity matching over
 * the bundled reviewed target table plus an injected synthetic table that
 * stands in for a future reviewed production pin. No AWS/DB/provider. */
import {expect,it} from 'vitest';
import {OPERATOR_TARGETS,attestedTarget,pinnedDbShas,type OperatorTarget} from '../../../../tools/embeddings/operator-targets.js';
const base=(t:OperatorTarget)=>({accountId:t.accountId,stage:t.stage,workerArn:t.workerArn,appName:t.appName,appStage:t.appStage});
const regions={executionRegion:'us-east-1',runtimeConfigurationRegion:'us-west-2'};
it('keeps the historical development identity exactly and leaves production unpinned',()=>{
 expect(OPERATOR_TARGETS.development).toEqual({accountId:'182498323408',stage:'development',workerArn:'arn:aws:lambda:us-west-2:182498323408:function:waka-development-BackgroundWorkerFunction-xxbrbmcx',appName:'waka',appStage:'development',dbSha256:'6fabf56590aab323e5eacfd976ce05566cde21553297c2edaa3f08d7ea6bebda'});
 expect(OPERATOR_TARGETS.production.dbSha256).toBe('');expect(pinnedDbShas()).toEqual([OPERATOR_TARGETS.development.dbSha256]);
 expect(attestedTarget({...base(OPERATOR_TARGETS.development),...regions},['executionRegion','runtimeConfigurationRegion'])).toBe(OPERATOR_TARGETS.development);
 expect(attestedTarget({...base(OPERATOR_TARGETS.production),...regions},['executionRegion','runtimeConfigurationRegion'])).toBeUndefined();
});
it('matches a pinned production target only exactly and never a mixed identity',()=>{
 const targets={...OPERATOR_TARGETS,production:{...OPERATOR_TARGETS.production,dbSha256:'b'.repeat(64)}};
 const prod=base(targets.production);
 expect(attestedTarget(prod,[],targets)).toBe(targets.production);expect(pinnedDbShas(targets)).toContain('b'.repeat(64));
 for(const bad of [{...prod,stage:'development'},{...prod,appStage:'development'},{...prod,workerArn:OPERATOR_TARGETS.development.workerArn},{...prod,accountId:'000000000000'},{...prod,extra:1},{...prod,...regions},null,[]])expect(attestedTarget(bad,[],targets)).toBeUndefined();
});
