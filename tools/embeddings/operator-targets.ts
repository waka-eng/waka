/** Reviewed operator targets and production gates, bundled into every child so
 * its hash covers them. The table is operator-targets.json, the same bytes the
 * Python wrappers load through operator_common.py (pinned by SHA there).
 * Development is the historical identity. Production's DB URI SHA256 is empty
 * until a reviewed commit pins it, and an empty pin never matches. */
import table from './operator-targets.json';
/** Defined by the offline builders: true only when built from a clean tree. */
declare const __WAKA_OPERATOR_SOURCE_CLEAN__:boolean|undefined;
/** Production-capable children must come from a clean, recorded source tree. */
export function productionBuildClean(){return typeof __WAKA_OPERATOR_SOURCE_CLEAN__!=='undefined'&&__WAKA_OPERATOR_SOURCE_CLEAN__===true;}
export type OperatorTarget={accountId:string;stage:string;workerArn:string;appName:string;appStage:string;dbSha256:string};
const build=(t:{accountId:string;stage:string;worker:string;appName:string;appStage:string;dbSha256:string}):OperatorTarget=>({accountId:t.accountId,stage:t.stage,workerArn:`arn:aws:lambda:us-west-2:${t.accountId}:function:${t.worker}`,appName:t.appName,appStage:t.appStage,dbSha256:t.dbSha256});
export const OPERATOR_TARGETS:{development:OperatorTarget;production:OperatorTarget}=Object.freeze({development:build(table.development),production:build(table.production)});
const BASE=['accountId','stage','workerArn','appName','appStage'] as const;
const HEX=/^[a-f0-9]{64}$/;
export const REFERENCE_USD_PER_MILLION=0.20,PRODUCTION_MAX_MANIFEST_MS=6*3600000,CONFIRMATION_WINDOW_MS=120000;
/** Exact match of an attestation's identity fields to ONE pinned target, or
 * undefined. `extra` names the closed region fields a sibling also requires;
 * the caller still checks their values. Unpinned or colliding pins never match. */
export function attestedTarget(a:unknown,extra:readonly string[]=[],targets:Record<string,OperatorTarget>=OPERATOR_TARGETS):OperatorTarget|undefined{
 if(!a||typeof a!=='object'||Array.isArray(a))return undefined;
 const v=a as Record<string,unknown>;
 if(Object.keys(v).sort().join()!==[...BASE,...extra].sort().join())return undefined;
 const pins=pinnedDbShas(targets);if(new Set(pins).size!==pins.length)return undefined;
 const t=Object.values(targets).find(t=>BASE.every(k=>v[k]===t[k]));
 return t&&HEX.test(t.dbSha256)?t:undefined;
}
/** Every DB fingerprint a reviewed target pins (unpinned production adds none). */
export function pinnedDbShas(targets:Record<string,OperatorTarget>=OPERATOR_TARGETS){return Object.values(targets).map(t=>t.dbSha256).filter(v=>HEX.test(v));}
/** The fingerprint is this target's pin and no other target's. */
export function fingerprintMatches(t:OperatorTarget,sha:unknown,targets:Record<string,OperatorTarget>=OPERATOR_TARGETS){return typeof sha==='string'&&sha===t.dbSha256&&!Object.values(targets).some(o=>o!==t&&o.dbSha256===sha);}
/** A production mutation needs the token the wrapper mints after the typed
 * phrase: bound to this manifest/operation hash and invocation, within 120 s.
 * Its nonce is recorded in the once marker, so it authorizes one invocation.
 * It proves the wrapper's confirmation flow ran, not that a person was there:
 * anyone able to run the child can deliberately construct one. */
export function productionConfirmed(c:unknown,mode:string,manifestSha256:string,invocationId:string,now=Date.now()){
 if(!c||typeof c!=='object'||Array.isArray(c)||Object.keys(c).sort().join()!=='confirmedAt,invocationId,nonce,phrase')return false;
 const v=c as Record<string,unknown>,at=typeof v.confirmedAt==='string'?Date.parse(v.confirmedAt):NaN;
 return v.phrase===`${mode} production ${manifestSha256.slice(0,12)}`&&v.invocationId===invocationId&&typeof v.nonce==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(v.nonce)&&Number.isFinite(at)&&at<=now+5000&&now-at<=CONFIRMATION_WINDOW_MS;
}
/** Production D1 caps, enforced in the child as in the wrapper. */
export function productionCapsSatisfied(caps:unknown,m:{profiles:unknown[];maxCellsPerInvocation:number;maxFormattedInputBytes:number;operationalAllowanceUsd:number}){
 if(!caps||typeof caps!=='object'||Array.isArray(caps)||Object.keys(caps).sort().join()!=='maxCells,maxProfiles,maxSpendUsd,priceUsdPerMillion')return false;
 const c=caps as Record<string,unknown>;
 if(!Number.isInteger(c.maxProfiles)||!Number.isInteger(c.maxCells)||typeof c.maxSpendUsd!=='number'||typeof c.priceUsdPerMillion!=='number')return false;
 const profiles=c.maxProfiles as number,cells=c.maxCells as number,spend=c.maxSpendUsd,price=c.priceUsdPerMillion;
 if(profiles<1||profiles>32||cells<1||cells>100||!(spend>0&&spend<=10)||!(price>=REFERENCE_USD_PER_MILLION&&price<=100))return false;
 return m.profiles.length<=profiles&&m.maxCellsPerInvocation<=cells&&m.maxFormattedInputBytes/1e6*price<=spend&&m.operationalAllowanceUsd<=spend;
}
