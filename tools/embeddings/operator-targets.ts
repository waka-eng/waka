/** Reviewed operator targets, bundled into every child so its hash covers them.
 * Development is the historical identity, unchanged. Production is a separate
 * pinned identity: its independently approved DB URI SHA256 is empty until a
 * reviewed commit pins it, and an empty pin refuses every production child.
 * The Python wrappers carry the same literals (they are hashed standalone);
 * a test asserts both copies stay identical. */
export const OPERATOR_TARGETS={
 development:{accountId:'182498323408',stage:'development',workerArn:'arn:aws:lambda:us-west-2:182498323408:function:waka-development-BackgroundWorkerFunction-xxbrbmcx',appName:'waka',appStage:'development',dbSha256:'6fabf56590aab323e5eacfd976ce05566cde21553297c2edaa3f08d7ea6bebda'},
 production:{accountId:'182498323408',stage:'production',workerArn:'arn:aws:lambda:us-west-2:182498323408:function:waka-production-BackgroundWorkerFunction-bantheuk',appName:'waka',appStage:'production',dbSha256:''},
} as const;
export type OperatorTarget={accountId:string;stage:string;workerArn:string;appName:string;appStage:string;dbSha256:string};
const BASE=['accountId','stage','workerArn','appName','appStage'] as const;
/** Exact match of an attestation's identity fields to ONE pinned target, or
 * undefined. `extra` names the closed region fields a sibling also requires;
 * the caller still checks their values. Unpinned production never matches. */
export function attestedTarget(a:unknown,extra:readonly string[]=[],targets:Record<string,OperatorTarget>=OPERATOR_TARGETS):OperatorTarget|undefined{
 if(!a||typeof a!=='object'||Array.isArray(a))return undefined;
 const v=a as Record<string,unknown>;
 if(Object.keys(v).sort().join()!==[...BASE,...extra].sort().join())return undefined;
 const t=Object.values(targets).find(t=>BASE.every(k=>v[k]===t[k]));
 return t&&/^[a-f0-9]{64}$/.test(t.dbSha256)?t:undefined;
}
/** Every DB fingerprint a reviewed target pins (unpinned production adds none). */
export function pinnedDbShas(targets:Record<string,OperatorTarget>=OPERATOR_TARGETS){return Object.values(targets).map(t=>t.dbSha256).filter(v=>/^[a-f0-9]{64}$/.test(v));}
