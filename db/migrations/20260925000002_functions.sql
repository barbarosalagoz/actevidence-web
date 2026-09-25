-- Functions run as their owner (the migration role) with a fixed search_path. Roles get EXECUTE on
-- exactly the functions they need; EXECUTE is revoked from PUBLIC in the grants migration.

-- Audit log is append-only: no UPDATE or TRUNCATE ever, and DELETE only inside purge_expired().
CREATE FUNCTION app.audit_log_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' AND current_setting('app.allow_audit_purge', true) = 'on' THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'audit_log is append-only (% blocked)', TG_OP USING ERRCODE = 'insufficient_privilege';
END
$$;
CREATE TRIGGER audit_log_append_only BEFORE UPDATE OR DELETE ON app.audit_log
  FOR EACH ROW EXECUTE FUNCTION app.audit_log_guard();
CREATE TRIGGER audit_log_no_truncate BEFORE TRUNCATE ON app.audit_log
  FOR EACH STATEMENT EXECUTE FUNCTION app.audit_log_guard();

-- Fixed-window counter. Returns true while the subject is within its limit.
CREATE FUNCTION app.consume_rate_limit(p_scope text, p_subject bytea, p_limit integer, p_window_seconds integer)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE
  v_window timestamptz;
  v_count  integer;
BEGIN
  IF p_limit < 1 OR p_window_seconds < 1 OR p_window_seconds > 86400 OR octet_length(p_subject) <> 32 THEN
    RAISE EXCEPTION 'invalid rate limit arguments';
  END IF;
  v_window := to_timestamp(floor(extract(epoch FROM clock_timestamp()) / p_window_seconds) * p_window_seconds);
  INSERT INTO rate_limits AS r (scope, subject_hash, window_start, count)
  VALUES (p_scope, p_subject, v_window, 1)
  ON CONFLICT (scope, subject_hash, window_start) DO UPDATE SET count = r.count + 1
  RETURNING count INTO v_count;
  RETURN v_count <= p_limit;
END
$$;

-- Marks a form-session nonce as used. Returns false if it was already used (replay).
CREATE FUNCTION app.consume_nonce(p_nonce bytea, p_expires_at timestamptz)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
BEGIN
  INSERT INTO consumed_nonces (nonce, expires_at) VALUES (p_nonce, p_expires_at) ON CONFLICT DO NOTHING;
  RETURN FOUND;
END
$$;

-- Coarse status for a requester holding the status token. Never exposes findings.
CREATE FUNCTION app.scan_request_status(p_token_hash bytea)
RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT CASE
           WHEN status IN ('pending_approval', 'approved', 'queued', 'running') THEN 'received'
           WHEN status = 'in_review' THEN 'in_review'
           WHEN status = 'completed' THEN 'completed'
           ELSE 'closed'
         END
  FROM scan_requests
  WHERE status_token_hash = p_token_hash
$$;

-- Retention purge. Rules (docs/SECURITY.md §3):
--   * paying clients (engagement): contract_end + 12 months -> engagement, its scan data and its lead
--   * scan data without an engagement: 6 months after it was closed (or created, if never closed)
--   * leads that never became clients: 12 months after last activity
--   * audit log: 24 months; rate-limit counters: 1 day; used nonces: once expired; sent notifications: 30 days
-- Every purged lead, scan request and engagement gets its own audit_log row (ids only, no personal data),
-- plus one summary row per run.
CREATE FUNCTION app.purge_expired(p_now timestamptz DEFAULT now())
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE
  n_eng_scans integer;
  n_engagements integer;
  n_eng_leads integer;
  n_scans integer;
  n_leads integer;
  n_audit integer;
  n_rate integer;
  n_nonces integer;
  n_notifications integer;
  v_eng_ids uuid[];
  v_eng_leads uuid[];
  summary jsonb;
BEGIN
  -- Engagements whose contract ended more than 12 months ago.
  SELECT coalesce(array_agg(id), '{}'), coalesce(array_agg(lead_id) FILTER (WHERE lead_id IS NOT NULL), '{}')
    INTO v_eng_ids, v_eng_leads
  FROM engagements
  WHERE contract_end IS NOT NULL AND contract_end + interval '12 months' < p_now;

  WITH gone AS (
    DELETE FROM scan_requests s WHERE s.engagement_id = ANY (v_eng_ids) RETURNING s.id
  )
  INSERT INTO audit_log (actor_type, actor_id, action, entity_type, entity_id, details)
  SELECT 'system', 'retention', 'retention.purge', 'scan_request', id,
         '{"rule": "client data: contract end + 12 months"}'::jsonb FROM gone;
  GET DIAGNOSTICS n_eng_scans = ROW_COUNT;

  WITH gone AS (
    DELETE FROM engagements g WHERE g.id = ANY (v_eng_ids) RETURNING g.id
  )
  INSERT INTO audit_log (actor_type, actor_id, action, entity_type, entity_id, details)
  SELECT 'system', 'retention', 'retention.purge', 'engagement', id,
         '{"rule": "client data: contract end + 12 months"}'::jsonb FROM gone;
  GET DIAGNOSTICS n_engagements = ROW_COUNT;

  WITH gone AS (
    DELETE FROM leads l WHERE l.id = ANY (v_eng_leads) RETURNING l.id
  )
  INSERT INTO audit_log (actor_type, actor_id, action, entity_type, entity_id, details)
  SELECT 'system', 'retention', 'retention.purge', 'lead', id,
         '{"rule": "client data: contract end + 12 months"}'::jsonb FROM gone;
  GET DIAGNOSTICS n_eng_leads = ROW_COUNT;

  -- Scan data that never became client work.
  WITH gone AS (
    DELETE FROM scan_requests s
    WHERE s.engagement_id IS NULL AND coalesce(s.closed_at, s.created_at) + interval '6 months' < p_now
    RETURNING s.id
  )
  INSERT INTO audit_log (actor_type, actor_id, action, entity_type, entity_id, details)
  SELECT 'system', 'retention', 'retention.purge', 'scan_request', id,
         '{"rule": "scan data without engagement: 6 months"}'::jsonb FROM gone;
  GET DIAGNOSTICS n_scans = ROW_COUNT;

  -- Leads that never became clients.
  WITH gone AS (
    DELETE FROM leads l
    WHERE l.last_activity_at + interval '12 months' < p_now
      AND NOT EXISTS (SELECT 1 FROM engagements e WHERE e.lead_id = l.id)
    RETURNING l.id
  )
  INSERT INTO audit_log (actor_type, actor_id, action, entity_type, entity_id, details)
  SELECT 'system', 'retention', 'retention.purge', 'lead', id,
         '{"rule": "lead without engagement: 12 months"}'::jsonb FROM gone;
  GET DIAGNOSTICS n_leads = ROW_COUNT;

  -- Housekeeping (no personal data involved).
  PERFORM set_config('app.allow_audit_purge', 'on', true);
  DELETE FROM audit_log WHERE at + interval '24 months' < p_now;
  GET DIAGNOSTICS n_audit = ROW_COUNT;
  PERFORM set_config('app.allow_audit_purge', 'off', true);

  DELETE FROM rate_limits WHERE window_start + interval '1 day' < p_now;
  GET DIAGNOSTICS n_rate = ROW_COUNT;
  DELETE FROM consumed_nonces WHERE expires_at < p_now;
  GET DIAGNOSTICS n_nonces = ROW_COUNT;
  DELETE FROM notifications WHERE status = 'sent' AND sent_at + interval '30 days' < p_now;
  GET DIAGNOSTICS n_notifications = ROW_COUNT;

  summary := jsonb_build_object(
    'client_scan_requests', n_eng_scans, 'engagements', n_engagements, 'client_leads', n_eng_leads,
    'scan_requests', n_scans, 'leads', n_leads, 'audit_rows', n_audit,
    'rate_limit_rows', n_rate, 'nonces', n_nonces, 'notifications', n_notifications,
    'as_of', p_now);
  INSERT INTO audit_log (actor_type, actor_id, action, details)
  VALUES ('system', 'retention', 'retention.run', summary);
  RETURN summary;
END
$$;
