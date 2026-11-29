/** Shared by the offline builders: the recorded source head and whether the
 * tree is clean. Only a clean build defines the production-capable flag the
 * children require. git gets HOME because some system configs need it and
 * callers may pass a minimal environment. Never loads env files. */
import {execFileSync} from 'node:child_process';
import {homedir} from 'node:os';
export function sourceState(root){
 const git=args=>execFileSync('git',['-C',root,...args],{encoding:'utf8',env:{...process.env,HOME:process.env.HOME??homedir()}}).trim();
 const dirty=Boolean(git(['status','--porcelain']));
 return {head:git(['rev-parse','HEAD']),dirty,productionCapable:!dirty,define:{__WAKA_OPERATOR_SOURCE_CLEAN__:dirty?'false':'true'}};
}
