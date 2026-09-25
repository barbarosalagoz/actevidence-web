-- Engine queue (P3). The engine never connects to the database: the API's engine routes call these
-- functions as ae_api_engine, a role that can execute them and nothing else. Every function checks
-- that the caller holds the job's lease (locked_by = '<credential id>:<worker id>').

-- Public keys the engine signs its request tokens with (PASETO v4.public, Ed25519).
CREATE TABLE app.engine_credentials (
  id           uuid PRIMARY KEY,
  created_at   timestamptz NOT NULL DEFAULT now(),
  created_by   text NOT NULL,
  label        text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 100),
  public_key   bytea NOT NULL UNIQUE CHECK (octet_length(public_key) = 32),
  scopes       text[] NOT NULL CHECK (
                 cardinality(scopes) >= 1
                 AND scopes <@ ARRAY['jobs:claim', 'jobs:heartbeat', 'jobs:complete', 'jobs:fail']::text[]),
  not_after    timestamptz NOT NULL,
  revoked_at   timestamptz,
  last_used_at timestamptz
);

-- Token replay cache: every jti is accepted once, until the token would have expired anyway.
CREATE TABLE app.engine_token_jtis (
  jti        bytea PRIMARY KEY CHECK (octet_length(jti) = 16),
  expires_at timestamptz NOT NULL
);

-- Politeness shared by every worker: the last top-level request to a host (1 per second per host).
CREATE TABLE app.host_navigations (
  host    text PRIMARY KEY CHECK (char_length(host) <= 253),
  last_at timestamptz NOT NULL
);

ALTER TABLE app.scan_jobs ADD COLUMN target_host text CHECK (char_length(target_host) <= 253);
ALTER TABLE app.scan_jobs ADD COLUMN heartbeat_at timestamptz;
-- At most one running job per host, so two workers never scan the same site at once.
CREATE UNIQUE INDEX scan_jobs_one_running_per_host ON app.scan_jobs (target_host) WHERE status = 'running';
CREATE INDEX scan_jobs_lease_idx ON app.scan_jobs (lease_expires_at) WHERE status = 'running';

-- The active credential's public key and scopes, or nothing if unknown, revoked or expired.
CREATE FUNCTION app.engine_credential(p_id uuid)
RETURNS TABLE (public_key bytea, scopes text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT c.public_key, c.scopes FROM engine_credentials c
  WHERE c.id = p_id AND c.revoked_at IS NULL AND c.not_after > now()
$$;

-- Records a token id; false if it was seen before (replay).
CREATE FUNCTION app.engine_consume_jti(p_credential uuid, p_jti bytea, p_expires_at timestamptz)
RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
BEGIN
  IF p_expires_at > now() + interval '5 minutes' THEN
    RAISE EXCEPTION 'token lifetime too long';
  END IF;
  INSERT INTO engine_token_jtis (jti, expires_at) VALUES (p_jti, p_expires_at) ON CONFLICT DO NOTHING;
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  UPDATE engine_credentials SET last_used_at = now() WHERE id = p_credential;
  RETURN true;
END
$$;

-- Expired leases go back to the queue with backoff, or fail after max_attempts.
CREATE FUNCTION app.reap_scan_jobs()
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE
  n integer;
BEGIN
  WITH expired AS (
    SELECT id FROM scan_jobs WHERE status = 'running' AND lease_expires_at < now() FOR UPDATE SKIP LOCKED
  ), reaped AS (
    UPDATE scan_jobs j
       SET status = CASE WHEN j.attempts >= j.max_attempts THEN 'failed' ELSE 'queued' END,
           run_after = now() + make_interval(secs => 30 * power(2, j.attempts)),
           error_code = 'lease_expired', locked_by = NULL, locked_at = NULL, lease_expires_at = NULL,
           heartbeat_at = NULL,
           finished_at = CASE WHEN j.attempts >= j.max_attempts THEN now() END
      FROM expired e WHERE j.id = e.id
    RETURNING j.id, j.status, j.scan_request_id
  ), requests AS (
    UPDATE scan_requests s SET status = CASE WHEN r.status = 'failed' THEN 'in_review' ELSE 'queued' END
      FROM reaped r WHERE s.id = r.scan_request_id
    RETURNING s.id
  )
  INSERT INTO audit_log (actor_type, actor_id, action, entity_type, entity_id, details)
  SELECT 'system', 'queue', 'scan_job.lease_expired', 'scan_job', r.id, jsonb_build_object('status', r.status)
  FROM reaped r;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END
$$;

-- Claims the oldest runnable job whose host has no running job. Only staff-approved requests have
-- jobs (the approval inserts them), and a closed request's job is never claimed.
CREATE FUNCTION app.claim_scan_job(p_worker text, p_lease_seconds integer)
RETURNS TABLE (job_id uuid, scan_request_id uuid, target_url text, target_host text, attempt integer,
               lease_expires_at timestamptz)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
#variable_conflict use_column
DECLARE
  c record;
BEGIN
  IF p_lease_seconds NOT BETWEEN 30 AND 600 OR p_worker !~ '^[0-9a-f-]{36}:[A-Za-z0-9._-]{1,64}$' THEN
    RAISE EXCEPTION 'invalid claim arguments';
  END IF;
  PERFORM reap_scan_jobs();
  FOR c IN
    SELECT j.id, r.target_host AS host
    FROM scan_jobs j JOIN scan_requests r ON r.id = j.scan_request_id
    WHERE j.status = 'queued' AND j.run_after <= now()
      AND r.status IN ('queued', 'running') AND r.decided_at IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM scan_jobs o WHERE o.status = 'running' AND o.target_host = r.target_host)
    ORDER BY j.created_at
    LIMIT 10
    FOR UPDATE OF j SKIP LOCKED
  LOOP
    BEGIN
      RETURN QUERY
        UPDATE scan_jobs j
           SET status = 'running', attempts = j.attempts + 1, locked_by = p_worker, locked_at = now(),
               heartbeat_at = now(), lease_expires_at = now() + make_interval(secs => p_lease_seconds),
               target_host = c.host, error_code = NULL
          FROM scan_requests r
         WHERE j.id = c.id AND r.id = j.scan_request_id
        RETURNING j.id, j.scan_request_id, r.target_url, r.target_host, j.attempts, j.lease_expires_at;
      UPDATE scan_requests SET status = 'running'
       WHERE id = (SELECT sj.scan_request_id FROM scan_jobs sj WHERE sj.id = c.id);
      INSERT INTO audit_log (actor_type, actor_id, action, entity_type, entity_id, details)
      VALUES ('engine', split_part(p_worker, ':', 1), 'scan_job.claimed', 'scan_job', c.id,
              jsonb_build_object('worker', split_part(p_worker, ':', 2)));
      RETURN;
    EXCEPTION WHEN unique_violation THEN
      CONTINUE; -- another worker started a job on this host a moment ago
    END;
  END LOOP;
END
$$;

-- Extends the caller's lease. No row if the job is not (or no longer) the caller's.
CREATE FUNCTION app.heartbeat_scan_job(p_job uuid, p_worker text, p_lease_seconds integer)
RETURNS TABLE (lease_expires_at timestamptz, cancelled boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
#variable_conflict use_column
BEGIN
  IF p_lease_seconds NOT BETWEEN 30 AND 600 THEN
    RAISE EXCEPTION 'invalid lease';
  END IF;
  RETURN QUERY
    UPDATE scan_jobs j
       SET heartbeat_at = now(), lease_expires_at = now() + make_interval(secs => p_lease_seconds)
      FROM scan_requests r
     WHERE j.id = p_job AND j.locked_by = p_worker AND j.status = 'running' AND j.lease_expires_at > now()
       AND r.id = j.scan_request_id
    RETURNING j.lease_expires_at, r.status = 'closed';
END
$$;

-- A navigation slot for the job's host: 0 when granted, otherwise the milliseconds to wait.
-- NULL if the job is not the caller's. "www." is ignored, so www.example.com and example.com share
-- one budget.
CREATE FUNCTION app.acquire_navigation(p_job uuid, p_worker text, p_interval_ms integer)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE
  v_host text;
  v_last timestamptz;
  v_now  timestamptz := clock_timestamp();
  v_gap  interval := make_interval(secs => p_interval_ms / 1000.0);
BEGIN
  IF p_interval_ms NOT BETWEEN 1000 AND 60000 THEN
    RAISE EXCEPTION 'invalid interval';
  END IF;
  SELECT regexp_replace(j.target_host, '^www\.', '') INTO v_host
  FROM scan_jobs j
  WHERE j.id = p_job AND j.locked_by = p_worker AND j.status = 'running' AND j.lease_expires_at > now();
  IF v_host IS NULL THEN
    RETURN NULL;
  END IF;
  INSERT INTO host_navigations AS h (host, last_at) VALUES (v_host, v_now)
  ON CONFLICT (host) DO UPDATE SET last_at = v_now WHERE h.last_at <= v_now - v_gap
  RETURNING h.last_at INTO v_last;
  IF FOUND THEN
    RETURN 0;
  END IF;
  SELECT h.last_at INTO v_last FROM host_navigations h WHERE h.host = v_host;
  RETURN greatest(1, ceil(extract(epoch FROM (v_last + v_gap - v_now)) * 1000))::integer;
END
$$;

-- Stores the result in one transaction. Findings always start pending_review (the column default);
-- nothing here can set a review status, and nothing is sent to anyone.
CREATE FUNCTION app.complete_scan_job(p_job uuid, p_worker text, p_engine_version text, p_outcome text,
                                      p_findings jsonb, p_evidence jsonb)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE
  v_request uuid;
  n_findings integer;
  n_evidence integer;
BEGIN
  IF p_outcome NOT IN ('ok', 'blocked_by_robots') OR jsonb_typeof(p_findings) <> 'array'
     OR jsonb_typeof(p_evidence) <> 'array' OR char_length(p_engine_version) > 100 THEN
    RAISE EXCEPTION 'invalid completion';
  END IF;
  SELECT j.scan_request_id INTO v_request FROM scan_jobs j
  WHERE j.id = p_job AND j.locked_by = p_worker AND j.status = 'running' AND j.lease_expires_at > now()
  FOR UPDATE;
  IF v_request IS NULL THEN
    RETURN NULL;
  END IF;

  INSERT INTO findings (id, scan_job_id, scan_request_id, control_id, engine_version, ai_likely, disclosure,
                        obvious_ai, confidence, widget_vendor, finding_sentence, disclosure_phrase,
                        greeting_redacted, name_detection)
  SELECT f.id, p_job, v_request, f.control_id, p_engine_version, f.ai_likely, f.disclosure, f.obvious_ai,
         f.confidence, f.widget_vendor, f.finding_sentence, f.disclosure_phrase, f.greeting_redacted,
         f.name_detection
  FROM jsonb_to_recordset(p_findings) AS f(id uuid, control_id text, ai_likely text, disclosure text,
       obvious_ai boolean, confidence smallint, widget_vendor text, finding_sentence text,
       disclosure_phrase text, greeting_redacted text, name_detection text);
  GET DIAGNOSTICS n_findings = ROW_COUNT;

  INSERT INTO evidence (id, scan_job_id, finding_id, kind, sha256, content_type, content, masked, metadata)
  SELECT e.id, p_job, e.finding_id, e.kind, decode(e.sha256, 'hex'), e.content_type,
         decode(e.content, 'base64'), coalesce(e.masked, false), coalesce(e.metadata, '{}')
  FROM jsonb_to_recordset(p_evidence) AS e(id uuid, finding_id uuid, kind text, sha256 text, content_type text,
       content text, masked boolean, metadata jsonb);
  GET DIAGNOSTICS n_evidence = ROW_COUNT;
  IF EXISTS (SELECT 1 FROM evidence ev WHERE ev.scan_job_id = p_job AND ev.finding_id IS NOT NULL
               AND NOT EXISTS (SELECT 1 FROM findings f WHERE f.id = ev.finding_id AND f.scan_job_id = p_job)) THEN
    RAISE EXCEPTION 'evidence refers to a finding of another job';
  END IF;

  UPDATE scan_jobs SET status = 'succeeded', finished_at = now(), lease_expires_at = NULL WHERE id = p_job;
  UPDATE scan_requests SET status = 'in_review' WHERE id = v_request;
  INSERT INTO audit_log (actor_type, actor_id, action, entity_type, entity_id, details)
  VALUES ('engine', split_part(p_worker, ':', 1), 'scan_job.completed', 'scan_job', p_job,
          jsonb_build_object('outcome', p_outcome, 'findings', n_findings, 'evidence', n_evidence));
  RETURN n_findings;
END
$$;

-- Gives the job back (retryable, with backoff) or fails it for good. A job that fails for good leaves
-- its request in_review, so staff see it; nothing is sent to the requester.
CREATE FUNCTION app.fail_scan_job(p_job uuid, p_worker text, p_error_code text, p_retryable boolean)
RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE
  v_status  text;
  v_request uuid;
BEGIN
  IF p_error_code !~ '^[a-z_]{1,64}$' THEN
    RAISE EXCEPTION 'invalid error code';
  END IF;
  UPDATE scan_jobs j
     SET status = CASE WHEN p_retryable AND j.attempts < j.max_attempts THEN 'queued' ELSE 'failed' END,
         run_after = now() + make_interval(secs => 60 * power(2, j.attempts)),
         error_code = p_error_code, locked_by = NULL, locked_at = NULL, lease_expires_at = NULL,
         heartbeat_at = NULL,
         finished_at = CASE WHEN p_retryable AND j.attempts < j.max_attempts THEN NULL ELSE now() END
   WHERE j.id = p_job AND j.locked_by = p_worker AND j.status = 'running' AND j.lease_expires_at > now()
  RETURNING j.status, j.scan_request_id INTO v_status, v_request;
  IF v_status IS NULL THEN
    RETURN NULL;
  END IF;
  UPDATE scan_requests SET status = CASE WHEN v_status = 'failed' THEN 'in_review' ELSE 'queued' END
   WHERE id = v_request;
  INSERT INTO audit_log (actor_type, actor_id, action, entity_type, entity_id, details)
  VALUES ('engine', split_part(p_worker, ':', 1), 'scan_job.failed', 'scan_job', p_job,
          jsonb_build_object('error_code', p_error_code, 'retryable', p_retryable, 'status', v_status));
  RETURN v_status;
END
$$;

-- Retention: the same rules as before (see 20260925000002_functions.sql), plus the engine's token
-- replay cache and navigation timestamps (no personal data; 1 day).
CREATE OR REPLACE FUNCTION app.purge_expired(p_now timestamptz DEFAULT now())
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
  n_jtis integer;
  n_navigations integer;
  v_eng_ids uuid[];
  v_eng_leads uuid[];
  summary jsonb;
BEGIN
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

  WITH gone AS (
    DELETE FROM scan_requests s
    WHERE s.engagement_id IS NULL AND coalesce(s.closed_at, s.created_at) + interval '6 months' < p_now
    RETURNING s.id
  )
  INSERT INTO audit_log (actor_type, actor_id, action, entity_type, entity_id, details)
  SELECT 'system', 'retention', 'retention.purge', 'scan_request', id,
         '{"rule": "scan data without engagement: 6 months"}'::jsonb FROM gone;
  GET DIAGNOSTICS n_scans = ROW_COUNT;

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
  DELETE FROM engine_token_jtis WHERE expires_at < p_now;
  GET DIAGNOSTICS n_jtis = ROW_COUNT;
  DELETE FROM host_navigations WHERE last_at + interval '1 day' < p_now;
  GET DIAGNOSTICS n_navigations = ROW_COUNT;

  summary := jsonb_build_object(
    'client_scan_requests', n_eng_scans, 'engagements', n_engagements, 'client_leads', n_eng_leads,
    'scan_requests', n_scans, 'leads', n_leads, 'audit_rows', n_audit,
    'rate_limit_rows', n_rate, 'nonces', n_nonces, 'notifications', n_notifications,
    'engine_jtis', n_jtis, 'host_navigations', n_navigations,
    'as_of', p_now);
  INSERT INTO audit_log (actor_type, actor_id, action, details)
  VALUES ('system', 'retention', 'retention.run', summary);
  RETURN summary;
END
$$;

-- Grants. New functions are executable by PUBLIC by default: revoke first, and make that the default
-- for anything this role creates in the schema from now on.
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
ALTER DEFAULT PRIVILEGES IN SCHEMA app REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;

GRANT USAGE ON SCHEMA app TO ae_api_engine;
GRANT EXECUTE ON FUNCTION
  app.engine_credential(uuid),
  app.engine_consume_jti(uuid, bytea, timestamptz),
  app.claim_scan_job(text, integer),
  app.heartbeat_scan_job(uuid, text, integer),
  app.acquire_navigation(uuid, text, integer),
  app.complete_scan_job(uuid, text, text, text, jsonb, jsonb),
  app.fail_scan_job(uuid, text, text, boolean)
TO ae_api_engine;

-- Staff (tailnet listener): register, list and revoke engine credentials.
GRANT SELECT, INSERT ON app.engine_credentials TO ae_api_staff;
GRANT UPDATE (revoked_at) ON app.engine_credentials TO ae_api_staff;
