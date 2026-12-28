-- The small picture of a picture already saved is stored later, by its owner's
-- browser. It is the same picture again and no material: without this, each one
-- advanced the owner's generation revision, which throws away the reading being
-- made at that moment and makes it a second time. The body is 0038's, with the
-- one column added to what is not looked at. Replaces no trigger and locks no table.
CREATE OR REPLACE FUNCTION "public"."source_generation_revision"() RETURNS trigger AS $$
DECLARE prior jsonb; current_row jsonb; source_ids uuid[]; owner_ids uuid[]; affected uuid[];
BEGIN
  prior := CASE WHEN TG_OP = 'INSERT' THEN NULL ELSE to_jsonb(OLD) END;
  current_row := CASE WHEN TG_OP = 'DELETE' THEN NULL ELSE to_jsonb(NEW) END;
  IF TG_OP = 'UPDATE' AND
    (prior - ARRAY['updated_at','enrichment_updated_at','enrichment_error_reason','small_picture']) IS NOT DISTINCT FROM
    (current_row - ARRAY['updated_at','enrichment_updated_at','enrichment_error_reason','small_picture']) THEN RETURN NEW; END IF;
  source_ids := CASE WHEN TG_TABLE_NAME = 'inspirations'
    THEN ARRAY[(prior->>'id')::uuid, (current_row->>'id')::uuid]
    ELSE ARRAY[(prior->>'inspiration_id')::uuid, (current_row->>'inspiration_id')::uuid] END;
  owner_ids := ARRAY[(prior->>'profile_id')::uuid, (current_row->>'profile_id')::uuid];
  SELECT array_agg(DISTINCT e.profile_id) INTO affected
    FROM signal_evidence e JOIN profiles p ON p.id = e.profile_id JOIN signals s ON s.id = e.signal_id
    WHERE e.inspiration_id = ANY(source_ids) AND e.owner_profile_id = ANY(owner_ids) AND (
      (p.type::text <> 'group' AND e.profile_id = e.owner_profile_id) OR
      (p.type::text = 'group' AND s.input_policy = 'group-public-v1' AND TG_TABLE_NAME <> 'reflections' AND (
        (TG_TABLE_NAME = 'inspirations' AND (prior->>'visibility' = 'public' OR current_row->>'visibility' = 'public')) OR
        (TG_TABLE_NAME = 'attachments' AND EXISTS (SELECT 1 FROM inspirations i WHERE i.id = e.inspiration_id AND i.visibility = 'public'))
      )));
  PERFORM advance_generation_revisions(affected);
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END;
$$ LANGUAGE plpgsql;
