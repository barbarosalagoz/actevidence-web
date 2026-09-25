-- Least privilege. Functions are executable by PUBLIC by default in PostgreSQL, so revoke first.
REVOKE EXECUTE ON ALL FUNCTIONS IN SCHEMA app FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA app FROM PUBLIC;

GRANT USAGE ON SCHEMA app TO ae_api_public, ae_api_staff, ae_maintenance;

-- Public listener: write-only for submissions. It cannot read leads or any scan data.
GRANT INSERT ON app.leads, app.scan_requests, app.audit_log, app.notifications TO ae_api_public;
GRANT EXECUTE ON FUNCTION app.consume_rate_limit(text, bytea, integer, integer) TO ae_api_public;
GRANT EXECUTE ON FUNCTION app.consume_nonce(bytea, timestamptz) TO ae_api_public;
GRANT EXECUTE ON FUNCTION app.scan_request_status(bytea) TO ae_api_public;

-- Staff listener (tailnet only): read for review, and narrowly scoped column updates.
GRANT SELECT ON app.leads, app.engagements, app.scan_requests, app.scan_jobs, app.findings, app.evidence,
  app.reports, app.audit_log TO ae_api_staff;
GRANT UPDATE (status, last_activity_at) ON app.leads TO ae_api_staff;
GRANT INSERT ON app.engagements TO ae_api_staff;
GRANT UPDATE (client_name, contract_end) ON app.engagements TO ae_api_staff;
GRANT UPDATE (status, decided_by, decided_at, closed_at, engagement_id) ON app.scan_requests TO ae_api_staff;
GRANT INSERT ON app.scan_jobs TO ae_api_staff;
GRANT UPDATE (review_status, reviewed_by, reviewed_at, reviewer_note) ON app.findings TO ae_api_staff;
GRANT INSERT ON app.reports TO ae_api_staff;
GRANT UPDATE (status, content, approved_by, approved_at, released_at) ON app.reports TO ae_api_staff;
GRANT INSERT ON app.audit_log TO ae_api_staff;

-- Maintenance: retention purge and the notification outbox.
GRANT EXECUTE ON FUNCTION app.purge_expired(timestamptz) TO ae_maintenance;
GRANT SELECT ON app.notifications TO ae_maintenance;
GRANT UPDATE (status, attempts, last_error, sent_at) ON app.notifications TO ae_maintenance;
GRANT INSERT ON app.audit_log TO ae_maintenance;
