/** WHAT THIS MOCKS, AND WHY (gate G6): nothing. Pure identity matching over
 * the bundled reviewed target table plus an injected synthetic table that
 * stands in for a future reviewed production pin. No AWS/DB/provider. */
import {expect,it} from 'vitest';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {OPERATOR_TARGETS,attestedTarget,pinnedDbShas,fingerprintMatches,productionConfirmed,productionCapsSatisfied,productionBuildClean,type OperatorTarget} from '../../../../tools/embeddings/operator-targets.js';
const base=(t:OperatorTarget)=>({accountId:t.accountId,stage:t.stage,workerArn:t.workerArn,appName:t.appName,appStage:t.appStage});
const regions={executionRegion:'us-east-1',runtimeConfigurationRegion:'us-west-2'};
it('keeps the historical development identity exactly and production unpinned or validly pinned',()=>{
 expect(OPERATOR_TARGETS.development).toEqual({accountId:'182498323408',stage:'development',workerArn:'arn:aws:lambda:us-west-2:182498323408:function:waka-development-BackgroundWorkerFunction-xxbrbmcx',appName:'waka',appStage:'development',dbSha256:'6fabf56590aab323e5eacfd976ce05566cde21553297c2edaa3f08d7ea6bebda'});
 // Unpinned today, or a valid reviewed pin distinct from development's.
 const pin=OPERATOR_TARGETS.production.dbSha256;expect(pin).toMatch(/^(|[a-f0-9]{64})$/);expect(pin).not.toBe(OPERATOR_TARGETS.development.dbSha256);
 expect(pinnedDbShas()).toEqual(pin?[OPERATOR_TARGETS.development.dbSha256,pin]:[OPERATOR_TARGETS.development.dbSha256]);
 expect(attestedTarget({...base(OPERATOR_TARGETS.development),...regions},['executionRegion','runtimeConfigurationRegion'])).toBe(OPERATOR_TARGETS.development);
 expect(attestedTarget({...base(OPERATOR_TARGETS.production),...regions},['executionRegion','runtimeConfigurationRegion'])).toBe(pin?OPERATOR_TARGETS.production:undefined);
 const unpinned={...OPERATOR_TARGETS,production:{...OPERATOR_TARGETS.production,dbSha256:''}};
 expect(attestedTarget(base(OPERATOR_TARGETS.production),[],unpinned)).toBeUndefined();
});
it('matches a pinned production target only exactly and never a mixed identity',()=>{
 const targets={...OPERATOR_TARGETS,production:{...OPERATOR_TARGETS.production,dbSha256:'b'.repeat(64)}};
 const prod=base(targets.production);
 expect(attestedTarget(prod,[],targets)).toBe(targets.production);expect(pinnedDbShas(targets)).toContain('b'.repeat(64));
 for(const bad of [{...prod,stage:'development'},{...prod,appStage:'development'},{...prod,workerArn:OPERATOR_TARGETS.development.workerArn},{...prod,accountId:'000000000000'},{...prod,extra:1},{...prod,...regions},null,[]])expect(attestedTarget(bad,[],targets)).toBeUndefined();
});
it('treats a fingerprint as valid only for its own target, never another pin',()=>{
 const targets={...OPERATOR_TARGETS,production:{...OPERATOR_TARGETS.production,dbSha256:'b'.repeat(64)}};
 expect(fingerprintMatches(targets.development,OPERATOR_TARGETS.development.dbSha256,targets)).toBe(true);
 expect(fingerprintMatches(targets.development,'b'.repeat(64),targets)).toBe(false);
 expect(fingerprintMatches(targets.production,OPERATOR_TARGETS.development.dbSha256,targets)).toBe(false);
 const colliding={...targets,production:{...targets.production,dbSha256:OPERATOR_TARGETS.development.dbSha256}};
 expect(attestedTarget(base(OPERATOR_TARGETS.development),[],colliding)).toBeUndefined();
});
it('accepts only a fresh confirmation token bound to this mode and manifest hash',()=>{
 const sha='c'.repeat(64),now=Date.now(),invocation=randomUUID(),good={phrase:'D1 production '+sha.slice(0,12),invocationId:invocation,confirmedAt:new Date(now-1000).toISOString(),nonce:randomUUID()};
 expect(productionConfirmed(good,'D1',sha,invocation,now)).toBe(true);
 expect(productionConfirmed(good,'D1',sha,randomUUID(),now)).toBe(false);
 for(const bad of [undefined,{},{...good,phrase:'D1 production '+'d'.repeat(12)},{...good,phrase:'C1 production '+sha.slice(0,12)},{...good,confirmedAt:new Date(now-121000).toISOString()},{...good,confirmedAt:new Date(now+60000).toISOString()},{...good,nonce:'x'},{...good,extra:1},{phrase:good.phrase,confirmedAt:good.confirmedAt,nonce:good.nonce}])expect(productionConfirmed(bad,'D1',sha,invocation,now)).toBe(false);
});
it('enforces production D1 caps and the reference price floor in the child',()=>{
 const m={profiles:[1],maxCellsPerInvocation:5,maxFormattedInputBytes:1000000,operationalAllowanceUsd:.5},caps={maxProfiles:1,maxCells:5,maxSpendUsd:1,priceUsdPerMillion:.2};
 expect(productionCapsSatisfied(caps,m)).toBe(true);
 for(const bad of [undefined,{...caps,priceUsdPerMillion:.1},{...caps,maxSpendUsd:.1},{...caps,maxProfiles:33},{...caps,maxCells:4},{...caps,maxSpendUsd:11},{...caps,extra:1}])expect(productionCapsSatisfied(bad,m)).toBe(false);
 expect(productionCapsSatisfied(caps,{...m,profiles:[1,2]})).toBe(false);expect(productionCapsSatisfied(caps,{...m,operationalAllowanceUsd:2})).toBe(false);
});
it('shares one JSON table with the Python wrappers',()=>{
 const table=JSON.parse(readFileSync(new URL('../../../../tools/embeddings/operator-targets.json',import.meta.url),'utf8'));
 expect(OPERATOR_TARGETS.production.workerArn).toBe(`arn:aws:lambda:us-west-2:${table.production.accountId}:function:${table.production.worker}`);expect(OPERATOR_TARGETS.production.dbSha256).toBe(table.production.dbSha256);
});
it('treats an unbuilt (or dirty-built) child as not production capable',()=>{expect(productionBuildClean()).toBe(false);});
