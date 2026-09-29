//! The anchor worker (docs/VERIFIED.md, Phase 3). One pass (`process_one`) claims a job through
//! `app.claim_anchor_job` and drives it as far as it can:
//!
//! - no transaction yet: work out the fee (the network's base fee or the p90 of recent fees, failing the
//!   job above MAX_FEE_STROOPS), read the issuer's sequence number, ask the signer, check the returned
//!   envelope locally, record it (before submitting), submit it, then wait for it;
//! - a transaction in flight (this pass's, or one taken over from a stopped worker): look it up on chain
//!   first. Found and valid: confirm. Not found: wait, and only once the chain has closed a ledger after
//!   its max_time (and the database agrees the time has passed) release the job for a rebuild with a
//!   fresh sequence number. A transaction is never resubmitted blindly; the only resend is of the same
//!   envelope this pass signed, after the node asked to try again later.
//!
//! The worker never holds a key. Errors leave the job to its lease, so another pass takes it over.

use std::{path::PathBuf, time::Duration};

use actevidence_stellar::{AccountId, Network, check_anchor_envelope, hex_lower};
use time::OffsetDateTime;
use uuid::Uuid;

use crate::{
    anchor::signer_client::{SignerReply, request_signature},
    chain::{
        AnchorCheck, check_found,
        rpc::{Rpc, SendOutcome, TxStatus, anchor_fee},
    },
};

#[derive(Clone, Debug)]
pub struct WorkerConfig {
    pub network: Network,
    pub issuer: AccountId,
    pub signer_public: AccountId,
    pub signer_socket: PathBuf,
    pub max_fee: u32,
    pub worker_id: String,
    pub lease_secs: i32,
    /// max_time = the latest ledger's close time + this.
    pub max_time_offset_secs: u64,
    pub poll: Duration,
    /// How long one pass waits for a submitted transaction before leaving it for a later pass.
    pub confirm_wait: Duration,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Outcome {
    Idle,
    Confirmed { anchor_id: Uuid, tx_hash: String },
    Failed { anchor_id: Uuid, error: String },
    Waiting { anchor_id: Uuid },
    Requeued { anchor_id: Uuid },
    SignerRefused { anchor_id: Uuid, code: String },
}

pub struct Worker {
    db: sqlx::PgPool,
    rpc: Rpc,
    cfg: WorkerConfig,
}

struct Job {
    id: Uuid,
    sha256: [u8; 32],
    tx_hash: Option<String>,
    max_time: Option<OffsetDateTime>,
}

fn db_err(e: sqlx::Error) -> String {
    match e {
        sqlx::Error::Database(d) => format!("database: {}", d.code().unwrap_or_default()),
        other => format!(
            "database: {}",
            other.to_string().lines().next().unwrap_or("")
        ),
    }
}

fn sqlstate(e: &sqlx::Error) -> Option<String> {
    match e {
        sqlx::Error::Database(d) => d.code().map(|c| c.into_owned()),
        _ => None,
    }
}

impl Worker {
    pub fn new(db: sqlx::PgPool, rpc: Rpc, cfg: WorkerConfig) -> Self {
        Self { db, rpc, cfg }
    }

    pub fn config(&self) -> &WorkerConfig {
        &self.cfg
    }

    async fn claim(&self) -> Result<Option<Job>, String> {
        let row = sqlx::query!(
            "SELECT anchor_id, sha256, tx_hash, max_time FROM app.claim_anchor_job($1, $2, $3, $4)",
            self.cfg.worker_id,
            "testnet",
            self.cfg.issuer.to_strkey(),
            self.cfg.lease_secs,
        )
        .fetch_optional(&self.db)
        .await
        .map_err(db_err)?;
        let Some(row) = row else { return Ok(None) };
        let (Some(id), Some(sha)) = (row.anchor_id, row.sha256) else {
            return Err("claim returned an incomplete job".into());
        };
        let sha256 = <[u8; 32]>::try_from(sha.as_slice())
            .map_err(|_| "claim returned a bad hash".to_owned())?;
        Ok(Some(Job {
            id,
            sha256,
            tx_hash: row.tx_hash,
            max_time: row.max_time,
        }))
    }

    async fn fail(&self, anchor: Uuid, error: &str) -> Result<Outcome, String> {
        sqlx::query!(
            "SELECT app.fail_anchor($1, $2, $3)",
            anchor,
            self.cfg.worker_id,
            error
        )
        .execute(&self.db)
        .await
        .map_err(db_err)?;
        tracing::error!(event = "anchor.failed", anchor = %anchor, error, "anchor job failed; needs attention");
        Ok(Outcome::Failed {
            anchor_id: anchor,
            error: error.to_owned(),
        })
    }

    /// Claims one job and drives it as far as this pass can.
    pub async fn process_one(&self) -> Result<Outcome, String> {
        let Some(job) = self.claim().await? else {
            return Ok(Outcome::Idle);
        };
        match job.tx_hash.clone() {
            None => self.build_and_submit(&job).await,
            Some(hash) => {
                tracing::info!(event = "anchor.resuming", anchor = %job.id, tx_hash = %hash, "looking up the transaction in flight");
                self.resolve(&job, &hash, job.max_time, None).await
            }
        }
    }

    async fn build_and_submit(&self, job: &Job) -> Result<Outcome, String> {
        let latest = self.rpc.latest_ledger().await.map_err(|e| e.to_string())?;
        let p90 = self
            .rpc
            .inclusion_fee_p90()
            .await
            .map_err(|e| e.to_string())?;
        let fee = match anchor_fee(latest.base_fee, p90, self.cfg.max_fee) {
            Ok(fee) => fee,
            Err(wanted) => {
                tracing::error!(event = "anchor.fee_above_cap", anchor = %job.id, wanted, cap = self.cfg.max_fee);
                return self.fail(job.id, "fee_above_cap").await;
            }
        };
        let Some(current) = self
            .rpc
            .account_sequence(&self.cfg.issuer)
            .await
            .map_err(|e| e.to_string())?
        else {
            return self.fail(job.id, "issuer_account_missing").await;
        };
        let sequence = current + 1;
        let max_time =
            u64::try_from(latest.close_time).unwrap_or(0) + self.cfg.max_time_offset_secs;
        let reply = request_signature(
            &self.cfg.signer_socket,
            &job.id.to_string(),
            &job.sha256,
            sequence,
            fee,
            max_time,
        )
        .await?;
        let (tx_hash, envelope) = match reply {
            SignerReply::Signed {
                tx_hash,
                envelope_xdr,
            } => (tx_hash, envelope_xdr),
            SignerReply::Refused(code) => {
                tracing::warn!(event = "anchor.signer_refused", anchor = %job.id, code = %code, "left for a later pass");
                return Ok(Outcome::SignerRefused {
                    anchor_id: job.id,
                    code,
                });
            }
        };
        // The signer is trusted to sign, not to sign the right thing: check what came back.
        let checked = check_anchor_envelope(
            &self.cfg.network,
            &envelope,
            &self.cfg.issuer,
            &[self.cfg.signer_public],
        )
        .map_err(|_| "the signer returned an envelope that is not our anchor".to_owned())?;
        let p = checked.params;
        if hex_lower(&checked.hash) != tx_hash
            || (p.sequence, p.fee, p.max_time, p.memo_hash) != (sequence, fee, max_time, job.sha256)
        {
            tracing::error!(event = "anchor.signer_mismatch", anchor = %job.id, "the signer signed something other than asked");
            return Err("signer mismatch".into());
        }
        let max_time_at =
            OffsetDateTime::from_unix_timestamp(i64::try_from(max_time).unwrap_or(i64::MAX))
                .map_err(|_| "max_time out of range".to_owned())?;
        // Recorded before it is submitted.
        sqlx::query_scalar!(
            "SELECT app.record_anchor_tx($1, $2, $3, $4, $5, $6, $7)",
            job.id,
            self.cfg.worker_id,
            tx_hash,
            sequence,
            i32::try_from(fee).unwrap_or(i32::MAX),
            max_time_at,
            envelope,
        )
        .fetch_one(&self.db)
        .await
        .map_err(db_err)?;
        let resend = self.submit(job.id, &tx_hash, &envelope).await;
        self.resolve(job, &tx_hash, Some(max_time_at), resend.then_some(envelope))
            .await
    }

    /// Submits; returns true if the node asked to try again later (the same envelope may be resent).
    async fn submit(&self, anchor: Uuid, tx_hash: &str, envelope: &str) -> bool {
        match self.rpc.send(envelope, tx_hash).await {
            Ok(SendOutcome::Pending | SendOutcome::Duplicate) => {
                if let Err(e) = sqlx::query!(
                    "SELECT app.mark_anchor_submitted($1, $2, $3)",
                    anchor,
                    self.cfg.worker_id,
                    tx_hash
                )
                .execute(&self.db)
                .await
                {
                    tracing::warn!(event = "anchor.mark_submitted_failed", anchor = %anchor, error = %db_err(e));
                }
                tracing::info!(event = "anchor.submitted", anchor = %anchor, tx_hash);
                false
            }
            Ok(SendOutcome::TryAgainLater) => true,
            Ok(SendOutcome::Error { .. }) => {
                // Rejected at submission: it will not be applied. Still, the rebuild waits for max_time.
                tracing::warn!(event = "anchor.rejected", anchor = %anchor, tx_hash);
                false
            }
            Err(e) => {
                tracing::warn!(event = "anchor.submit_unknown", anchor = %anchor, tx_hash, error = %e);
                false
            }
        }
    }

    async fn heartbeat(&self, anchor: Uuid) -> Result<(), String> {
        sqlx::query_scalar!(
            "SELECT app.heartbeat_anchor_job($1, $2, $3)",
            anchor,
            self.cfg.worker_id,
            self.cfg.lease_secs
        )
        .fetch_one(&self.db)
        .await
        .map(|_| ())
        .map_err(db_err)
    }

    async fn resolve(
        &self,
        job: &Job,
        tx_hash: &str,
        max_time: Option<OffsetDateTime>,
        mut resend: Option<String>,
    ) -> Result<Outcome, String> {
        let deadline = tokio::time::Instant::now() + self.cfg.confirm_wait;
        loop {
            self.heartbeat(job.id).await?;
            let (chain_closed_after_max_time, code) = match self
                .rpc
                .get_transaction(tx_hash)
                .await
                .map_err(|e| e.to_string())?
            {
                TxStatus::Success(tx) => {
                    return match check_found(
                        &tx,
                        &self.cfg.network,
                        &self.cfg.issuer,
                        &[self.cfg.signer_public],
                        tx_hash,
                        &job.sha256,
                    ) {
                        AnchorCheck::Verified(v) => {
                            sqlx::query!(
                                "SELECT app.confirm_anchor($1, $2, $3, $4, $5)",
                                job.id,
                                self.cfg.worker_id,
                                tx_hash,
                                i64::from(v.ledger),
                                v.closed_at,
                            )
                            .execute(&self.db)
                            .await
                            .map_err(db_err)?;
                            tracing::info!(event = "anchor.confirmed", anchor = %job.id, tx_hash, ledger = v.ledger);
                            Ok(Outcome::Confirmed {
                                anchor_id: job.id,
                                tx_hash: tx_hash.to_owned(),
                            })
                        }
                        other => {
                            tracing::error!(event = "anchor.chain_mismatch", anchor = %job.id, tx_hash, check = ?other);
                            Err("the transaction on chain is not the recorded anchor".into())
                        }
                    };
                }
                TxStatus::Failed { .. } => (true, "tx_failed"),
                TxStatus::NotFound {
                    latest_close_time, ..
                } => {
                    let passed = max_time.is_some_and(|m| latest_close_time > m.unix_timestamp());
                    (passed, "tx_expired")
                }
            };
            if chain_closed_after_max_time {
                match sqlx::query_scalar!(
                    "SELECT app.expire_anchor_tx($1, $2, $3, $4)",
                    job.id,
                    self.cfg.worker_id,
                    tx_hash,
                    code
                )
                .fetch_one(&self.db)
                .await
                {
                    Ok(Some(state)) if state == "failed" => {
                        tracing::error!(event = "anchor.failed", anchor = %job.id, error = code, "attempts exhausted; needs attention");
                        return Ok(Outcome::Failed {
                            anchor_id: job.id,
                            error: code.to_owned(),
                        });
                    }
                    Ok(_) => {
                        tracing::info!(event = "anchor.requeued", anchor = %job.id, tx_hash, reason = code);
                        return Ok(Outcome::Requeued { anchor_id: job.id });
                    }
                    // The database's clock margin has not passed yet: keep waiting.
                    Err(e) if sqlstate(&e).as_deref() == Some("AE409") => {}
                    Err(e) => return Err(db_err(e)),
                }
            }
            if tokio::time::Instant::now() >= deadline {
                return Ok(Outcome::Waiting { anchor_id: job.id });
            }
            if let Some(envelope) = resend.take() {
                resend = self
                    .submit(job.id, tx_hash, &envelope)
                    .await
                    .then_some(envelope);
            }
            tokio::time::sleep(self.cfg.poll).await;
        }
    }

    /// Runs passes until `stop` resolves. Idle and waiting passes back off by `idle`.
    pub async fn run(&self, idle: Duration, stop: impl std::future::Future<Output = ()>) {
        tokio::pin!(stop);
        loop {
            let pause = match self.process_one().await {
                Ok(Outcome::Idle | Outcome::Waiting { .. } | Outcome::SignerRefused { .. }) => idle,
                Ok(_) => Duration::ZERO,
                Err(e) => {
                    tracing::warn!(event = "anchor.pass_error", error = %e);
                    idle
                }
            };
            tokio::select! {
                () = &mut stop => return,
                () = tokio::time::sleep(pause) => {}
            }
        }
    }
}
