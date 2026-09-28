-- ActEvidence Verified: erasure of an issued report's PDF bytes for a documented legal reason (for
-- example a data subject's erasure request). Only the bytes go: the index row, its hash, the anchor
-- and its history stay, and the public lookup shows that the issuer erased the content, and when.
-- app.erase_report_content() is the only way; the immutability triggers allow exactly this change.

ALTER TABLE app.issued_reports
  ADD COLUMN content_erased_at     timestamptz,
  ADD COLUMN content_erased_by     text,
  -- Internal only: it may name the request, so it is never returned by the public lookup or written to
  -- the audit log.
  ADD COLUMN content_erased_reason text CHECK (content_erased_reason IS NULL
                                              OR char_length(content_erased_reason) BETWEEN 3 AND 500),
  ADD CONSTRAINT issued_reports_erasure_complete CHECK (
    (content_erased_at IS NULL) = (content_erased_by IS NULL)
    AND (content_erased_at IS NULL) = (content_erased_reason IS NULL)),
  ADD CONSTRAINT issued_reports_erasure_after_issue CHECK (content_erased_at IS NULL OR status <> 'reserved');

-- As before, plus: the three erasure fields may be set once (from NULL), on an active or revoked report,
-- and never change afterwards.
CREATE OR REPLACE FUNCTION app.issued_reports_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  -- Fields that may change after activation.
  v_mutable text[] := ARRAY['report_id', 'updated_at', 'status', 'revoked_by', 'revoked_at', 'revoked_reason'];
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'reserved' THEN
      RAISE EXCEPTION 'issued reports are kept indefinitely' USING ERRCODE = 'check_violation';
    END IF;
    RETURN OLD;
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'reserved' OR NEW.content_erased_at IS NOT NULL THEN
      RAISE EXCEPTION 'issued reports start reserved' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF NEW.id <> OLD.id OR NEW.public_id <> OLD.public_id THEN
    RAISE EXCEPTION 'id and public_id are immutable' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT (OLD.status = NEW.status
          OR (OLD.status = 'reserved' AND NEW.status = 'active')
          OR (OLD.status = 'active' AND NEW.status = 'revoked')) THEN
    RAISE EXCEPTION 'invalid issued report transition % -> %', OLD.status, NEW.status
      USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status = 'revoked' THEN
    v_mutable := ARRAY['report_id', 'updated_at'];
  END IF;
  IF OLD.content_erased_at IS NULL THEN
    v_mutable := v_mutable || ARRAY['content_erased_at', 'content_erased_by', 'content_erased_reason'];
  END IF;
  IF OLD.status <> 'reserved' AND (to_jsonb(NEW) - v_mutable) IS DISTINCT FROM (to_jsonb(OLD) - v_mutable) THEN
    RAISE EXCEPTION 'an issued report cannot change after activation' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END
$$;

-- Report files: no update, ever. A delete only inside erase_report_content(), for the report it has just
-- marked as erased (the setting names that report). No role has DELETE on the table, so only the
-- function's owner can reach this path.
CREATE FUNCTION app.report_files_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE'
     AND coalesce(current_setting('app.erasing_report', true), '') = OLD.issued_report_id::text
     AND EXISTS (SELECT 1 FROM app.issued_reports r
                  WHERE r.id = OLD.issued_report_id AND r.content_erased_at IS NOT NULL) THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'report_files is immutable (% blocked)', TG_OP USING ERRCODE = 'check_violation';
END
$$;
DROP TRIGGER report_files_immutable ON app.report_files;
CREATE TRIGGER report_files_immutable BEFORE UPDATE OR DELETE ON app.report_files
  FOR EACH ROW EXECUTE FUNCTION app.report_files_guard();

CREATE FUNCTION app.erase_report_content(p_public_id text, p_actor text, p_reason text)
RETURNS timestamptz
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE
  v_report issued_reports%ROWTYPE;
  v_at timestamptz := now();
  v_bytes integer;
BEGIN
  SELECT * INTO v_report FROM issued_reports WHERE public_id = p_public_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'issued report not found' USING ERRCODE = 'AE404';
  END IF;
  IF v_report.status = 'reserved' THEN
    RAISE EXCEPTION 'nothing to erase: no PDF was issued for this ID' USING ERRCODE = 'AE409';
  END IF;
  IF v_report.content_erased_at IS NOT NULL THEN
    RAISE EXCEPTION 'the content was already erased' USING ERRCODE = 'AE409';
  END IF;
  IF p_reason IS NULL OR char_length(btrim(p_reason)) < 3 OR char_length(p_reason) > 500 THEN
    RAISE EXCEPTION 'a reason of 3 to 500 characters is required' USING ERRCODE = 'AE422';
  END IF;
  UPDATE issued_reports
     SET content_erased_at = v_at, content_erased_by = p_actor, content_erased_reason = p_reason, updated_at = v_at
   WHERE id = v_report.id;
  PERFORM set_config('app.erasing_report', v_report.id::text, true);
  DELETE FROM report_files WHERE issued_report_id = v_report.id RETURNING octet_length(content) INTO v_bytes;
  PERFORM set_config('app.erasing_report', '', true);
  IF v_bytes IS NULL THEN
    RAISE EXCEPTION 'no stored content for this report' USING ERRCODE = 'AE409';
  END IF;
  INSERT INTO audit_log (actor_type, actor_id, action, entity_type, entity_id, details)
  VALUES ('staff', p_actor, 'issued_report.content_erased', 'issued_report', v_report.id,
          jsonb_build_object('public_id', p_public_id, 'sha256', encode(v_report.sha256, 'hex'), 'bytes', v_bytes));
  RETURN v_at;
END
$$;

-- The lookup gains content_erased_at (never the reason). A changed result type needs DROP + CREATE.
DROP FUNCTION app.verification_lookup(text, bytea);
CREATE FUNCTION app.verification_lookup(p_public_id text, p_sha256 bytea)
RETURNS TABLE (public_id text, sha256 bytea, status text, revoked_reason text, revoked_at timestamptz,
               issued_at timestamptz, content_erased_at timestamptz, anchor_state text, network text,
               issuer_account text, tx_hash text, ledger bigint, anchored_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT r.public_id, r.sha256, r.status, r.revoked_reason, r.revoked_at, r.issued_at, r.content_erased_at,
         CASE WHEN a.state = 'confirmed' THEN 'confirmed' ELSE 'pending' END,
         a.network, a.issuer_account,
         CASE WHEN a.state = 'confirmed' THEN a.tx_hash END,
         CASE WHEN a.state = 'confirmed' THEN a.ledger END,
         CASE WHEN a.state = 'confirmed' THEN a.anchored_at END
    FROM issued_reports r JOIN anchors a ON a.issued_report_id = r.id
   WHERE r.status IN ('active', 'revoked')
     AND ((p_public_id IS NOT NULL AND p_sha256 IS NULL AND r.public_id = p_public_id)
       OR (p_sha256 IS NOT NULL AND p_public_id IS NULL AND r.sha256 = p_sha256))
$$;

REVOKE EXECUTE ON FUNCTION app.report_files_guard(), app.erase_report_content(text, text, text),
  app.verification_lookup(text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.erase_report_content(text, text, text) TO ae_api_staff;
GRANT EXECUTE ON FUNCTION app.verification_lookup(text, bytea) TO ae_api_public;
