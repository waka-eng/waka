-- New input for a review answer waiting on an unreadable embedding space
-- re-checks within five seconds instead of at the hourly check; its support
-- correction needs no space. Otherwise identical to 0058's definition.
CREATE OR REPLACE FUNCTION request_review_answer_work(owner_id uuid, review_id uuid, response_id uuid)
RETURNS TABLE(job_id uuid,request_version bigint,created boolean) AS $$
DECLARE affected uuid[]; input_payload jsonb;
BEGIN
  IF NOT EXISTS(SELECT 1 FROM profiles p WHERE p.id=owner_id AND p.type::text<>'group') THEN RETURN; END IF;
  SELECT array_agg(DISTINCT id) INTO affected FROM (
    SELECT e.signal_id AS id FROM signal_review_evidence e WHERE e.profile_id=owner_id AND e.answer_id=response_id
    UNION SELECT r.signal_id FROM review_signal_support r WHERE r.profile_id=owner_id AND r.answer_id=response_id
    UNION SELECT unnest(r.signal_ids) FROM review_answer_processing r WHERE r.profile_id=owner_id AND r.answer_id=response_id
  ) linked;
  input_payload:=jsonb_build_object('answerId',response_id,'sessionId',review_id,'signalIds',to_jsonb(coalesce(affected,ARRAY[]::uuid[])));
  RETURN QUERY INSERT INTO background_jobs AS j(profile_id,type,payload,max_attempts,idempotency_key,run_after)
    VALUES(owner_id,'derive_review_answer',input_payload,3,'derive_review_answer:'||owner_id::text||':'||response_id::text,now()+interval '5 seconds')
    ON CONFLICT(idempotency_key) WHERE idempotency_key IS NOT NULL DO UPDATE SET
      request_version=j.request_version+1,
      status=CASE WHEN j.status IN ('succeeded','failed') THEN 'pending'::background_job_status ELSE j.status END,
      payload=jsonb_build_object('answerId',response_id,'sessionId',review_id,'signalIds',
        (SELECT coalesce(jsonb_agg(DISTINCT value),'[]'::jsonb) FROM jsonb_array_elements(coalesce(j.payload->'signalIds','[]'::jsonb)||(input_payload->'signalIds')) value)),
      attempts=CASE WHEN j.status IN ('succeeded','failed') THEN 0 ELSE j.attempts END,
      run_after=CASE WHEN j.status IN ('succeeded','failed') THEN now()+interval '5 seconds'
        WHEN j.status='pending' AND j.payload ? 'embeddingSpaceHeld' THEN LEAST(j.run_after,now()+interval '5 seconds')
        ELSE j.run_after END,
      locked_at=CASE WHEN j.status IN ('succeeded','failed') THEN NULL ELSE j.locked_at END,
      last_error=NULL,rerun_requested=CASE WHEN j.status='running' THEN true WHEN j.status IN ('succeeded','failed') THEN false ELSE j.rerun_requested END,
      updated_at=clock_timestamp()
    RETURNING j.id,j.request_version,(xmax=0);
END;
$$ LANGUAGE plpgsql;
