-- ActEvidence schema. Text columns use CHECK constraints (rather than enums) so states can evolve with
-- plain migrations. Length limits mirror the API's validation as a second line of defence.

CREATE SCHEMA IF NOT EXISTS app;
REVOKE ALL ON SCHEMA app FROM PUBLIC;

-- Leads: form submissions. Personal data; retention 12 months unless an engagement follows.
CREATE TABLE app.leads (
  id               uuid PRIMARY KEY,
  created_at       timestamptz NOT NULL DEFAULT now(),
  last_activity_at timestamptz NOT NULL DEFAULT now(),
  topic            text NOT NULL CHECK (topic IN ('review', 'workshop', 'other')),
  name             text NOT NULL CHECK (char_length(name) BETWEEN 2 AND 120),
  email            text NOT NULL CHECK (char_length(email) BETWEEN 3 AND 254),
  company          text NOT NULL CHECK (char_length(company) BETWEEN 1 AND 160),
  website          text NOT NULL DEFAULT '' CHECK (char_length(website) <= 300),
  system           text NOT NULL DEFAULT '' CHECK (char_length(system) <= 200),
  touchpoint       text NOT NULL DEFAULT '' CHECK (char_length(touchpoint) <= 500),
  markets          text NOT NULL DEFAULT '' CHECK (char_length(markets) <= 200),
  message          text NOT NULL CHECK (char_length(message) BETWEEN 10 AND 2000),
  consent_version  text NOT NULL,
  consent_at       timestamptz NOT NULL,
  -- Keyed hash of the client IP (HMAC), never the IP itself.
  ip_hash          bytea CHECK (octet_length(ip_hash) = 32),
  status           text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'contacted', 'closed'))
);
CREATE INDEX leads_created_at_idx ON app.leads (created_at);

-- Engagements mark paying clients. Their data is kept for the contract term plus 12 months.
CREATE TABLE app.engagements (
  id             uuid PRIMARY KEY,
  created_at     timestamptz NOT NULL DEFAULT now(),
  created_by     text NOT NULL,
  lead_id        uuid UNIQUE REFERENCES app.leads (id) ON DELETE RESTRICT,
  client_name    text NOT NULL CHECK (char_length(client_name) BETWEEN 1 AND 160),
  contract_start date NOT NULL,
  -- NULL while the contract is running; retention starts from this date.
  contract_end   date CHECK (contract_end IS NULL OR contract_end >= contract_start)
);

CREATE TABLE app.scan_requests (
  id                uuid PRIMARY KEY,
  created_at        timestamptz NOT NULL DEFAULT now(),
  status            text NOT NULL DEFAULT 'pending_approval' CHECK (status IN (
                      'pending_approval', 'approved', 'rejected', 'queued', 'running',
                      'in_review', 'completed', 'closed')),
  target_url        text NOT NULL CHECK (char_length(target_url) <= 2048),
  target_host       text NOT NULL CHECK (char_length(target_host) <= 253),
  -- Requester contact (personal data; purged with the scan data).
  contact_email     text NOT NULL CHECK (char_length(contact_email) BETWEEN 3 AND 254),
  consent_at        timestamptz NOT NULL,
  -- SHA-256 of the requester's status token; the token itself is never stored.
  status_token_hash bytea NOT NULL UNIQUE CHECK (octet_length(status_token_hash) = 32),
  lead_id           uuid REFERENCES app.leads (id) ON DELETE SET NULL,
  engagement_id     uuid REFERENCES app.engagements (id) ON DELETE RESTRICT,
  requester_ip_hash bytea CHECK (octet_length(requester_ip_hash) = 32),
  decided_by        text,
  decided_at        timestamptz,
  closed_at         timestamptz
);
CREATE INDEX scan_requests_status_idx ON app.scan_requests (status, created_at);
CREATE INDEX scan_requests_host_idx ON app.scan_requests (target_host, created_at);

-- Postgres job queue between API and engine (claimed with FOR UPDATE SKIP LOCKED, P3).
CREATE TABLE app.scan_jobs (
  id               uuid PRIMARY KEY,
  scan_request_id  uuid NOT NULL REFERENCES app.scan_requests (id) ON DELETE CASCADE,
  created_at       timestamptz NOT NULL DEFAULT now(),
  status           text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'cancelled')),
  attempts         integer NOT NULL DEFAULT 0 CHECK (attempts >= 0),
  max_attempts     integer NOT NULL DEFAULT 3 CHECK (max_attempts BETWEEN 1 AND 10),
  run_after        timestamptz NOT NULL DEFAULT now(),
  locked_by        text,
  locked_at        timestamptz,
  lease_expires_at timestamptz,
  error_code       text CHECK (char_length(error_code) <= 100),
  finished_at      timestamptz
);
CREATE INDEX scan_jobs_claim_idx ON app.scan_jobs (run_after, created_at) WHERE status = 'queued';

-- Findings from the engine. Nothing leaves the system until a person approves it.
CREATE TABLE app.findings (
  id                uuid PRIMARY KEY,
  scan_job_id       uuid NOT NULL REFERENCES app.scan_jobs (id) ON DELETE CASCADE,
  scan_request_id   uuid NOT NULL REFERENCES app.scan_requests (id) ON DELETE CASCADE,
  created_at        timestamptz NOT NULL DEFAULT now(),
  control_id        text NOT NULL,
  engine_version    text NOT NULL,
  ai_likely         text NOT NULL CHECK (ai_likely IN ('yes', 'no', 'unknown')),
  disclosure        text NOT NULL CHECK (disclosure IN ('present', 'absent', 'unknown')),
  obvious_ai        boolean NOT NULL DEFAULT false,
  confidence        smallint NOT NULL CHECK (confidence BETWEEN 0 AND 10),
  widget_vendor     text,
  finding_sentence  text NOT NULL DEFAULT '' CHECK (char_length(finding_sentence) <= 600),
  disclosure_phrase text NOT NULL DEFAULT '' CHECK (char_length(disclosure_phrase) <= 200),
  -- Greeting with staff names replaced by [name]; see name_detection.
  greeting_redacted text NOT NULL DEFAULT '' CHECK (char_length(greeting_redacted) <= 2000),
  name_detection    text NOT NULL DEFAULT 'none' CHECK (name_detection IN ('none', 'masked', 'needs_review')),
  review_status     text NOT NULL DEFAULT 'pending_review'
                      CHECK (review_status IN ('pending_review', 'approved', 'rejected', 'needs_changes')),
  reviewed_by       text,
  reviewed_at       timestamptz,
  reviewer_note     text CHECK (char_length(reviewer_note) <= 2000)
);
CREATE INDEX findings_review_idx ON app.findings (review_status, created_at);

CREATE TABLE app.evidence (
  id           uuid PRIMARY KEY,
  scan_job_id  uuid NOT NULL REFERENCES app.scan_jobs (id) ON DELETE CASCADE,
  finding_id   uuid REFERENCES app.findings (id) ON DELETE CASCADE,
  created_at   timestamptz NOT NULL DEFAULT now(),
  kind         text NOT NULL CHECK (kind IN ('screenshot', 'page_url', 'signals')),
  sha256       bytea NOT NULL CHECK (octet_length(sha256) = 32),
  content_type text,
  -- Screenshots only; capped at 2 MB.
  content      bytea CHECK (content IS NULL OR octet_length(content) <= 2097152),
  masked       boolean NOT NULL DEFAULT false,
  metadata     jsonb NOT NULL DEFAULT '{}'
);

CREATE TABLE app.reports (
  id              uuid PRIMARY KEY,
  scan_request_id uuid NOT NULL REFERENCES app.scan_requests (id) ON DELETE CASCADE,
  version         integer NOT NULL CHECK (version >= 1),
  created_at      timestamptz NOT NULL DEFAULT now(),
  created_by      text NOT NULL,
  status          text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'released')),
  content         jsonb NOT NULL DEFAULT '{}',
  approved_by     text,
  approved_at     timestamptz,
  released_at     timestamptz,
  UNIQUE (scan_request_id, version)
);

-- Append-only audit trail. Never contains personal data: identifiers and counts only.
CREATE TABLE app.audit_log (
  id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  at          timestamptz NOT NULL DEFAULT now(),
  actor_type  text NOT NULL CHECK (actor_type IN ('system', 'staff', 'api', 'engine')),
  actor_id    text NOT NULL,
  action      text NOT NULL,
  entity_type text,
  entity_id   uuid,
  details     jsonb NOT NULL DEFAULT '{}'
);
CREATE INDEX audit_log_at_idx ON app.audit_log (at);
CREATE INDEX audit_log_entity_idx ON app.audit_log (entity_type, entity_id);

-- Fixed-window rate limit counters keyed by a keyed hash of the subject (IP or domain).
CREATE TABLE app.rate_limits (
  scope        text NOT NULL,
  subject_hash bytea NOT NULL,
  window_start timestamptz NOT NULL,
  count        integer NOT NULL,
  PRIMARY KEY (scope, subject_hash, window_start)
);

-- Single-use form-session nonces (replay protection for dwell/CSRF tokens).
CREATE TABLE app.consumed_nonces (
  nonce      bytea PRIMARY KEY CHECK (octet_length(nonce) = 16),
  expires_at timestamptz NOT NULL
);

-- Notification outbox. Bodies carry identifiers only, never personal data.
CREATE TABLE app.notifications (
  id         uuid PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now(),
  kind       text NOT NULL CHECK (kind IN ('lead_received', 'scan_request_received')),
  entity_id  uuid NOT NULL,
  status     text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'failed')),
  attempts   integer NOT NULL DEFAULT 0,
  last_error text CHECK (char_length(last_error) <= 300),
  sent_at    timestamptz
);
CREATE INDEX notifications_pending_idx ON app.notifications (created_at) WHERE status = 'pending';
