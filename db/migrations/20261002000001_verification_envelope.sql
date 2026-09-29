-- ActEvidence Verified, Phase 4: the public lookup also returns the confirmed anchor's signed envelope, so
-- the verify page can check the signature itself when the transaction is older than what it can read from
-- the network directly (tier 2, docs/VERIFIED.md). The envelope is public on chain anyway. Only the
-- confirmed attempt's envelope is returned, never one that was not applied.

DROP FUNCTION app.verification_lookup(text, bytea);
CREATE FUNCTION app.verification_lookup(p_public_id text, p_sha256 bytea)
RETURNS TABLE (public_id text, sha256 bytea, status text, revoked_reason text, revoked_at timestamptz,
               issued_at timestamptz, content_erased_at timestamptz, anchor_state text, network text,
               issuer_account text, tx_hash text, ledger bigint, anchored_at timestamptz, envelope_xdr text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT r.public_id, r.sha256, r.status, r.revoked_reason, r.revoked_at, r.issued_at, r.content_erased_at,
         CASE WHEN a.state = 'confirmed' THEN 'confirmed' ELSE 'pending' END,
         a.network, a.issuer_account,
         CASE WHEN a.state = 'confirmed' THEN a.tx_hash END,
         CASE WHEN a.state = 'confirmed' THEN a.ledger END,
         CASE WHEN a.state = 'confirmed' THEN a.anchored_at END,
         (SELECT x.envelope_xdr FROM anchor_attempts x
           WHERE a.state = 'confirmed' AND x.anchor_id = a.id AND x.outcome = 'confirmed' AND x.tx_hash = a.tx_hash)
    FROM issued_reports r JOIN anchors a ON a.issued_report_id = r.id
   WHERE r.status IN ('active', 'revoked')
     AND ((p_public_id IS NOT NULL AND p_sha256 IS NULL AND r.public_id = p_public_id)
       OR (p_sha256 IS NOT NULL AND p_public_id IS NULL AND r.sha256 = p_sha256))
$$;

REVOKE EXECUTE ON FUNCTION app.verification_lookup(text, bytea) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.verification_lookup(text, bytea) TO ae_api_public;
