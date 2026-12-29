import {sql} from 'drizzle-orm';
import type {getDb} from './db.js';

type Tx=Parameters<Parameters<ReturnType<typeof getDb>['transaction']>[0]>[0];
// Code-pinned request admission, independent of provider slots / job budgets.
export const CHAT_REQUEST_LIMITS={minute:20,hour:120} as const;
export class ChatRateLimitError extends Error {
  readonly code='chat_rate_limited';
  constructor(readonly retryAfterSeconds:number){super('Too many chat requests. Keep your draft and try again shortly.');}
}

/** Call only for a NEW accepted action, in the product mutation transaction.
 * The upsert acquires one account row lock; after waiting, RETURNING observes
 * that latest locked row. Database time is sampled after acquisition. Both
 * windows charge together, or the caller throws and rolls the whole tx back.
 * Product/profile/conversation locks precede this row, and no product locks
 * are acquired afterwards. No second connection, process cache or client IP.
 */
export const chargeChatRequest=(tx:Tx,accountId:string)=>charge(tx,accountId,'account_chat_limits',CHAT_REQUEST_LIMITS);

/** The same admission for a press on a line (`line-reactions.ts`), in a count of its own:
 * reacting never uses up a chat. */
export const REACTION_LIMITS={minute:30,hour:200} as const;
export const chargeReaction=(tx:Tx,accountId:string)=>charge(tx,accountId,'account_reaction_limits',REACTION_LIMITS);

async function charge(tx:Tx,accountId:string,name:'account_chat_limits'|'account_reaction_limits',limits:{minute:number;hour:number}){
  const counts=sql.identifier(name);
  const rows=await tx.execute(sql`
    INSERT INTO ${counts}(account_id,minute_started_at,minute_count,hour_started_at,hour_count)
    VALUES(${accountId}::uuid,clock_timestamp(),1,clock_timestamp(),1)
    ON CONFLICT(account_id) DO UPDATE SET
      (minute_started_at,minute_count,hour_started_at,hour_count)=(
        SELECT
          CASE WHEN t.now>=${counts}.minute_started_at+interval '60 seconds' THEN t.now ELSE ${counts}.minute_started_at END,
          CASE WHEN t.now>=${counts}.minute_started_at+interval '60 seconds' THEN 1 ELSE ${counts}.minute_count+1 END,
          CASE WHEN t.now>=${counts}.hour_started_at+interval '3600 seconds' THEN t.now ELSE ${counts}.hour_started_at END,
          CASE WHEN t.now>=${counts}.hour_started_at+interval '3600 seconds' THEN 1 ELSE ${counts}.hour_count+1 END
        FROM (SELECT clock_timestamp() AS now) t
      )
    RETURNING minute_started_at,minute_count,hour_started_at,hour_count,clock_timestamp() AS clock
  `);
  const row=rows[0] as unknown as {minute_started_at:Date|string;minute_count:number;hour_started_at:Date|string;hour_count:number;clock:Date|string};
  if(row.minute_count>limits.minute||row.hour_count>limits.hour){
    const now=new Date(row.clock).getTime();
    const minuteStart=new Date(row.minute_started_at).getTime(),hourStart=new Date(row.hour_started_at).getTime();
    const wait=Math.max(row.minute_count>limits.minute?minuteStart+60000-now:0,row.hour_count>limits.hour?hourStart+3600000-now:0);
    throw new ChatRateLimitError(Math.max(1,Math.min(3600,Math.ceil(wait/1000))));
  }
}
