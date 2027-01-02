// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): nothing; actual scoped localStorage and
 * compare-before-write receipts. */
import {beforeEach,expect,it} from 'vitest';
import {clearConversationDraft,leftUnsent,readConversationDrafts,storeConversationDraft} from '../src/lib/conversation-drafts';
const scope={accountId:'a',profileId:'p'};
beforeEach(()=>localStorage.clear());
it('refuses stale overwrite/removal and keeps other profiles separate',()=>{
  const value={id:crypto.randomUUID(),writer:crypto.randomUUID(),updatedAt:1,revision:0,pending:false,content:'one'};
  const first=storeConversationDraft(scope,'c',value),second=storeConversationDraft(scope,'c',{...value,content:'two'},first);
  expect(()=>storeConversationDraft(scope,'c',{...value,content:'stale'},first)).toThrow();clearConversationDraft(first);expect(readConversationDrafts(scope,'c')).toEqual([second]);expect(readConversationDrafts({...scope,profileId:'other'},'c')).toEqual([]);
});

it('resume looks only in the current account and profile, even when ids have the same length',()=>{
  const mine={id:crypto.randomUUID(),writer:crypto.randomUUID(),updatedAt:100,revision:0,pending:false,content:'My draft'};
  const other={...mine,id:crypto.randomUUID(),updatedAt:200,content:'Other profile'};
  const otherAccount={...other,id:crypto.randomUUID(),updatedAt:300,content:'Other account'};
  storeConversationDraft(scope,'new:general',mine);
  storeConversationDraft({...scope,profileId:'q'},'new:general',other);
  storeConversationDraft({...scope,accountId:'b'},crypto.randomUUID(),otherAccount);
  expect(leftUnsent(scope,undefined,400,true)).toEqual({journal:'new:general',value:mine});
  expect(leftUnsent({...scope,profileId:'z'},undefined,400,true)).toBeNull();
});
