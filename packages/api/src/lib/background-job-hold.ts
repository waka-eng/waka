/** `embedding_space`: the profile's space is not readable yet. Such a hold
 * is not active support work, and it keeps the job's last error. */
export type BackgroundJobHoldReason = 'support' | 'cadence' | 'embedding_space';

/** A deliberate wait returns its attempt; it is not a failed model call.
 * `spent` keeps the claim in the model budget when it already paid for work. */
export class BackgroundJobHeldError extends Error {
  constructor(readonly heldUntil: Date, message: string, readonly reason: BackgroundJobHoldReason = 'support', readonly spent = false) {
    super(message); this.name = 'BackgroundJobHeldError';
  }
}
