/**
 * HOW MUCH OF ONE PERSON'S RECORDINGS IS WRITTEN OUT IN A DAY.
 *
 * The hourly job budget counts recordings, and a transcription is paid for by
 * its length: sixty starts of five minutes each is five hours of sound an
 * hour. This counts the length.
 *
 * It never refuses a recording. The sound is kept and plays; past the
 * allowance the job waits for the window to open and is then written out.
 */
import {eq,sql} from 'drizzle-orm';
import {profiles} from '../db/index.js';
import type {ReserveTranscription} from './audio-transcription.js';
import {BackgroundJobHeldError} from './background-job-hold.js';
import type {WakaDb} from './inspiration-embeddings.js';
import {MODEL_BUDGET_RELEASE_MARGIN_MS,TRANSCRIPTION_SECONDS_PER_ACCOUNT,TRANSCRIPTION_WINDOW_MS} from './model-budget.js';

/** Said on the recording while it waits. */
export const TRANSCRIPTION_WAITS='audio_daily_limit';
export class TranscriptionAllowanceSpent extends BackgroundJobHeldError {
  constructor(until:Date){super(until,'Transcription allowance waits','support');this.name='TranscriptionAllowanceSpent';}
}

/** One statement takes the seconds or leaves the row alone, so two workers
 * cannot both take the last minute. The window starts at the first recording
 * and starts again at the first one after it ends. */
export function reserveTranscription(db:WakaDb,profileId:string):ReserveTranscription{
  return async measured=>{
    const seconds=Math.ceil(measured),length=sql`${TRANSCRIPTION_WINDOW_MS}*interval '1 millisecond'`;
    const [owner]=await db.select({accountId:profiles.accountId}).from(profiles).where(eq(profiles.id,profileId));
    // No account, nobody to count it against: a profile that is not a person's.
    if(!owner?.accountId)return async()=>undefined;
    const accountId=owner.accountId;
    const taken=await db.execute(sql`
      INSERT INTO account_transcription_limits AS spent (account_id,window_started_at,seconds)
      VALUES (${accountId}::uuid,clock_timestamp(),${seconds})
      ON CONFLICT (account_id) DO UPDATE SET
        window_started_at=CASE WHEN spent.window_started_at+${length}<=clock_timestamp() THEN clock_timestamp() ELSE spent.window_started_at END,
        seconds=CASE WHEN spent.window_started_at+${length}<=clock_timestamp() THEN EXCLUDED.seconds ELSE spent.seconds+EXCLUDED.seconds END
      WHERE spent.window_started_at+${length}<=clock_timestamp() OR spent.seconds+EXCLUDED.seconds<=${TRANSCRIPTION_SECONDS_PER_ACCOUNT}
      RETURNING window_started_at::text AS started`);
    if(!taken.length){
      const [row]=await db.execute(sql`SELECT window_started_at+${length} AS until FROM account_transcription_limits WHERE account_id=${accountId}::uuid`);
      const until=row?new Date(row.until as string|Date).getTime():Date.now()+TRANSCRIPTION_WINDOW_MS;
      throw new TranscriptionAllowanceSpent(new Date(until+MODEL_BUDGET_RELEASE_MARGIN_MS));
    }
    const started=taken[0]!.started as string;
    // Only to the window it was taken from; a later one never lent it.
    return async()=>{await db.execute(sql`UPDATE account_transcription_limits SET seconds=GREATEST(seconds-${seconds},0)
      WHERE account_id=${accountId}::uuid AND window_started_at=${started}::timestamptz`);};
  };
}
