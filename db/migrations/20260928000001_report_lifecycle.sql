-- Report lifecycle: build (approved findings only) -> review and approve -> release.
-- Release is a separate, explicitly confirmed staff action; nothing releases a report automatically.
-- The staff role loses direct INSERT/UPDATE on reports: the three functions below are the only way to
-- create or change one, and a trigger enforces the transitions even for the table owner.

ALTER TABLE app.reports
  ADD COLUMN content_sha256 bytea CHECK (content_sha256 IS NULL OR octet_length(content_sha256) = 32),
  ADD COLUMN review_note    text  CHECK (char_length(review_note) <= 2000),
  ADD COLUMN released_by    text;

-- At most one released report per scan request.
CREATE UNIQUE INDEX reports_one_released_idx ON app.reports (scan_request_id) WHERE status = 'released';

-- Transitions: draft -> approved -> released. Content is immutable; released reports are frozen.
CREATE FUNCTION app.reports_lifecycle_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'draft' OR NEW.content_sha256 IS NULL OR NEW.approved_at IS NOT NULL OR NEW.released_at IS NOT NULL THEN
      RAISE EXCEPTION 'reports start as drafts with a content hash' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.status = 'released' THEN
    RAISE EXCEPTION 'released reports cannot change' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.content IS DISTINCT FROM OLD.content OR NEW.content_sha256 IS DISTINCT FROM OLD.content_sha256
     OR NEW.scan_request_id <> OLD.scan_request_id OR NEW.version <> OLD.version THEN
    RAISE EXCEPTION 'report content is immutable; build a new version' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT coalesce((OLD.status = 'draft' AND NEW.status = 'approved' AND NEW.approved_by IS NOT NULL AND NEW.approved_at IS NOT NULL)
          OR (OLD.status = 'approved' AND NEW.status = 'released' AND NEW.released_by IS NOT NULL AND NEW.released_at IS NOT NULL
              -- coalesce: an unset setting is NULL, and NULL here would silently allow the update.
              AND coalesce(current_setting('app.release_confirmed', true), '') = NEW.id::text), false) THEN
    RAISE EXCEPTION 'invalid report transition % -> %', OLD.status, NEW.status USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;
CREATE TRIGGER reports_lifecycle BEFORE INSERT OR UPDATE ON app.reports
  FOR EACH ROW EXECUTE FUNCTION app.reports_lifecycle_guard();

-- Builds a new draft version from the scan request's approved findings. Refuses while any finding is
-- still undecided, and when nothing is approved. Leaves out reviewer notes and the requester's contact.
CREATE FUNCTION app.build_report(p_scan_request uuid, p_actor text)
RETURNS TABLE (report_id uuid, report_version integer, report_sha256 bytea, finding_count integer)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE
  v_request scan_requests%ROWTYPE;
  v_undecided integer;
  v_findings jsonb;
  v_count integer;
  v_content jsonb;
  v_sha bytea;
  v_version integer;
  v_id uuid := gen_random_uuid();
BEGIN
  SELECT * INTO v_request FROM scan_requests WHERE id = p_scan_request FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'scan request not found' USING ERRCODE = 'AE404';
  END IF;
  SELECT count(*) INTO v_undecided FROM findings
   WHERE scan_request_id = p_scan_request AND review_status IN ('pending_review', 'needs_changes');
  IF v_undecided > 0 THEN
    RAISE EXCEPTION '% finding(s) still need a review decision', v_undecided USING ERRCODE = 'AE409';
  END IF;

  SELECT coalesce(jsonb_agg(f.item ORDER BY f.created_at, f.id), '[]'::jsonb), count(*)
    INTO v_findings, v_count
  FROM (
    SELECT fi.created_at, fi.id, jsonb_build_object(
      'id', fi.id,
      'controlId', fi.control_id,
      'aiLikely', fi.ai_likely,
      'disclosure', fi.disclosure,
      'obviousAi', fi.obvious_ai,
      'confidence', fi.confidence,
      'widgetVendor', fi.widget_vendor,
      'findingSentence', fi.finding_sentence,
      'disclosurePhrase', fi.disclosure_phrase,
      'greetingRedacted', fi.greeting_redacted,
      'engineVersion', fi.engine_version,
      'reviewedAt', fi.reviewed_at,
      'evidence', coalesce((
        SELECT jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'sha256', encode(e.sha256, 'hex'), 'masked', e.masked)
                         ORDER BY e.created_at, e.id)
        FROM evidence e WHERE e.finding_id = fi.id), '[]'::jsonb)
    ) AS item
    FROM findings fi
    WHERE fi.scan_request_id = p_scan_request AND fi.review_status = 'approved'
  ) f;
  IF v_count = 0 THEN
    RAISE EXCEPTION 'no approved findings to report' USING ERRCODE = 'AE422';
  END IF;

  SELECT coalesce(max(version), 0) + 1 INTO v_version FROM reports WHERE scan_request_id = p_scan_request;
  v_content := jsonb_build_object(
    'schema', 1,
    'scanRequestId', p_scan_request,
    'target', jsonb_build_object('url', v_request.target_url, 'host', v_request.target_host),
    'version', v_version,
    'builtAt', now(),
    'findings', v_findings,
    'limitations', 'Educational and technical readiness review of the user-facing flow on the dates stated. Not legal advice, not a formal audit and not a certificate of compliance.'
  );
  v_sha := sha256(convert_to(v_content::text, 'UTF8'));

  INSERT INTO reports (id, scan_request_id, version, created_by, status, content, content_sha256)
  VALUES (v_id, p_scan_request, v_version, p_actor, 'draft', v_content, v_sha);
  INSERT INTO audit_log (actor_type, actor_id, action, entity_type, entity_id, details)
  VALUES ('staff', p_actor, 'report.built', 'report', v_id,
          jsonb_build_object('scan_request_id', p_scan_request, 'version', v_version, 'findings', v_count,
                             'content_sha256', encode(v_sha, 'hex')));
  RETURN QUERY SELECT v_id, v_version, v_sha, v_count;
END
$$;

-- Approves a draft. The caller must present the hash of the content they reviewed.
CREATE FUNCTION app.approve_report(p_report uuid, p_actor text, p_content_sha256 bytea, p_note text)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE
  v_report reports%ROWTYPE;
BEGIN
  SELECT * INTO v_report FROM reports WHERE id = p_report FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'report not found' USING ERRCODE = 'AE404';
  END IF;
  IF v_report.status <> 'draft' THEN
    RAISE EXCEPTION 'only drafts can be approved (status %)', v_report.status USING ERRCODE = 'AE409';
  END IF;
  IF p_content_sha256 IS DISTINCT FROM v_report.content_sha256 THEN
    RAISE EXCEPTION 'content hash does not match the report' USING ERRCODE = 'AE422';
  END IF;
  UPDATE reports SET status = 'approved', approved_by = p_actor, approved_at = now(), review_note = p_note
  WHERE id = p_report;
  INSERT INTO audit_log (actor_type, actor_id, action, entity_type, entity_id, details)
  VALUES ('staff', p_actor, 'report.approved', 'report', p_report,
          jsonb_build_object('content_sha256', encode(p_content_sha256, 'hex'), 'version', v_report.version));
END
$$;

-- Releases an approved report. Separate from approval and explicitly confirmed: the caller must present
-- the content hash and the exact phrase 'RELEASE <report id>'. Marks the scan request completed.
CREATE FUNCTION app.release_report(p_report uuid, p_actor text, p_content_sha256 bytea, p_confirmation text)
RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE
  v_report reports%ROWTYPE;
  v_at timestamptz := now();
BEGIN
  SELECT * INTO v_report FROM reports WHERE id = p_report FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'report not found' USING ERRCODE = 'AE404';
  END IF;
  IF v_report.status <> 'approved' THEN
    RAISE EXCEPTION 'only approved reports can be released (status %)', v_report.status USING ERRCODE = 'AE409';
  END IF;
  IF p_confirmation IS DISTINCT FROM 'RELEASE ' || p_report::text THEN
    RAISE EXCEPTION 'release not confirmed' USING ERRCODE = 'AE422';
  END IF;
  IF p_content_sha256 IS DISTINCT FROM v_report.content_sha256 THEN
    RAISE EXCEPTION 'content hash does not match the report' USING ERRCODE = 'AE422';
  END IF;
  IF EXISTS (SELECT 1 FROM reports WHERE scan_request_id = v_report.scan_request_id AND status = 'released') THEN
    RAISE EXCEPTION 'another version of this report is already released' USING ERRCODE = 'AE409';
  END IF;

  PERFORM set_config('app.release_confirmed', p_report::text, true);
  UPDATE reports SET status = 'released', released_by = p_actor, released_at = v_at WHERE id = p_report;
  PERFORM set_config('app.release_confirmed', '', true);
  UPDATE scan_requests SET status = 'completed' WHERE id = v_report.scan_request_id;
  INSERT INTO audit_log (actor_type, actor_id, action, entity_type, entity_id, details)
  VALUES ('staff', p_actor, 'report.released', 'report', p_report,
          jsonb_build_object('scan_request_id', v_report.scan_request_id, 'version', v_report.version,
                             'content_sha256', encode(p_content_sha256, 'hex')));
  RETURN v_at;
END
$$;

-- Privileges: reports are created and changed only through the functions above.
REVOKE INSERT, UPDATE ON app.reports FROM ae_api_staff;
REVOKE EXECUTE ON FUNCTION app.build_report(uuid, text), app.approve_report(uuid, text, bytea, text),
  app.release_report(uuid, text, bytea, text), app.reports_lifecycle_guard() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.build_report(uuid, text), app.approve_report(uuid, text, bytea, text),
  app.release_report(uuid, text, bytea, text) TO ae_api_staff;
