//! ActEvidence Verified: the one Stellar transaction shape we anchor with (docs/VERIFIED.md).
//!
//! A transaction from the issuer account with a single `BumpSequence { bump_to: 0 }` operation (a no-op
//! that moves no funds), `MEMO_HASH(sha256 of the PDF)`, and time bounds `[0, max_time]`, so a lost
//! transaction provably expires. This crate builds it, computes its hash, signs it and checks a signed
//! envelope against that exact shape. It has no network access and no I/O: the anchor signer (Phase 3)
//! links it and nothing else of the API.

pub mod signers;

use base64::{Engine, engine::general_purpose::STANDARD as B64};
use ed25519_dalek::{Signer as _, SigningKey, VerifyingKey};
use sha2::{Digest, Sha256};
use stellar_xdr::{
    BumpSequenceOp, DecoratedSignature, Hash, Limits, Memo, MuxedAccount, Operation, OperationBody,
    Preconditions, ReadXdr, SequenceNumber, Signature, SignatureHint, TimeBounds, TimePoint,
    Transaction, TransactionEnvelope, TransactionExt, TransactionV1Envelope, Uint256, WriteXdr,
};
use zeroize::Zeroizing;

/// `ENVELOPE_TYPE_TX` from the XDR `EnvelopeType` enum, as it appears in the signature payload.
const ENVELOPE_TYPE_TX: [u8; 4] = 2i32.to_be_bytes();
/// Decoding limits for envelopes from outside (the network, our database, a browser): an anchor
/// envelope is a few hundred bytes and shallow.
const DECODE_LIMITS: Limits = Limits {
    depth: 32,
    len: 4096,
};
/// The furthest ahead a `max_time` may be, relative to the caller's clock.
pub const MAX_TIME_WINDOW_SECS: u64 = 600;

#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum Error {
    #[error("invalid network passphrase")]
    Passphrase,
    #[error("invalid account (expected a G... public key)")]
    Account,
    #[error("invalid signing seed")]
    Seed,
    #[error("invalid transaction parameters: {0}")]
    Params(&'static str),
    #[error("XDR encoding failed")]
    Xdr,
    #[error("not an ActEvidence anchor transaction: {0}")]
    Shape(&'static str),
    #[error("no valid signature from an accepted key")]
    Signature,
}

pub type Result<T> = std::result::Result<T, Error>;

/// A Stellar network, identified by its passphrase (from configuration, never hardcoded).
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Network {
    passphrase: String,
    id: [u8; 32],
}

impl Network {
    pub fn new(passphrase: &str) -> Result<Self> {
        if passphrase.trim().is_empty() || passphrase.len() > 256 {
            return Err(Error::Passphrase);
        }
        Ok(Self {
            passphrase: passphrase.to_owned(),
            id: Sha256::digest(passphrase.as_bytes()).into(),
        })
    }

    pub fn passphrase(&self) -> &str {
        &self.passphrase
    }

    /// `network_id = SHA-256(passphrase)`.
    pub fn id(&self) -> [u8; 32] {
        self.id
    }
}

/// A Stellar account public key (`G...`).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct AccountId(pub [u8; 32]);

impl AccountId {
    pub fn parse(strkey: &str) -> Result<Self> {
        stellar_strkey::ed25519::PublicKey::from_string(strkey)
            .map(|k| Self(k.0))
            .map_err(|_| Error::Account)
    }

    pub fn to_strkey(&self) -> String {
        stellar_strkey::ed25519::PublicKey(self.0)
            .to_string()
            .as_str()
            .to_owned()
    }
}

impl std::fmt::Display for AccountId {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.to_strkey())
    }
}

/// Everything that varies between two anchor transactions.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct AnchorParams {
    /// The issuer account (transaction source).
    pub source: AccountId,
    /// The transaction's sequence number: the account's current sequence plus one.
    pub sequence: i64,
    /// Total fee in stroops (one operation).
    pub fee: u32,
    /// Unix seconds after which the transaction can no longer be applied.
    pub max_time: u64,
    /// SHA-256 of the final PDF bytes.
    pub memo_hash: [u8; 32],
}

impl AnchorParams {
    /// Parameter checks that do not depend on a clock or a fee policy (the signer adds those).
    pub fn validate(&self) -> Result<()> {
        if self.sequence <= 0 {
            return Err(Error::Params("sequence must be positive"));
        }
        if self.fee == 0 {
            return Err(Error::Params("fee must be positive"));
        }
        if self.max_time == 0 {
            return Err(Error::Params("max_time is required"));
        }
        Ok(())
    }
}

/// Builds the anchor transaction. The shape is fixed; only `params` vary.
pub fn anchor_transaction(params: &AnchorParams) -> Result<Transaction> {
    params.validate()?;
    let operations = vec![Operation {
        source_account: None,
        body: OperationBody::BumpSequence(BumpSequenceOp {
            bump_to: SequenceNumber(0),
        }),
    }]
    .try_into()
    .map_err(|_| Error::Xdr)?;
    Ok(Transaction {
        source_account: MuxedAccount::Ed25519(Uint256(params.source.0)),
        fee: params.fee,
        seq_num: SequenceNumber(params.sequence),
        cond: Preconditions::Time(TimeBounds {
            min_time: TimePoint(0),
            max_time: TimePoint(params.max_time),
        }),
        memo: Memo::Hash(Hash(params.memo_hash)),
        operations,
        ext: TransactionExt::V0,
    })
}

/// `SHA-256(network_id || ENVELOPE_TYPE_TX || transaction XDR)`: the transaction hash, and the message
/// that is signed.
pub fn transaction_hash(network: &Network, tx: &Transaction) -> Result<[u8; 32]> {
    let tx_xdr = tx.to_xdr(Limits::none()).map_err(|_| Error::Xdr)?;
    let mut h = Sha256::new();
    h.update(network.id());
    h.update(ENVELOPE_TYPE_TX);
    h.update(&tx_xdr);
    Ok(h.finalize().into())
}

/// An Ed25519 signing key. The seed is zeroized when this is dropped, and it is never printed.
pub struct Keypair {
    key: SigningKey,
}

impl Keypair {
    /// From the raw 32-byte seed.
    pub fn from_seed(seed: &[u8; 32]) -> Self {
        Self {
            key: SigningKey::from_bytes(seed),
        }
    }

    /// From an `S...` secret seed string.
    pub fn from_secret_strkey(secret: &str) -> Result<Self> {
        let seed = Zeroizing::new(
            stellar_strkey::ed25519::PrivateKey::from_string(secret.trim())
                .map_err(|_| Error::Seed)?
                .0,
        );
        Ok(Self::from_seed(&seed))
    }

    pub fn public(&self) -> AccountId {
        AccountId(self.key.verifying_key().to_bytes())
    }

    /// Signs a transaction hash; returns the decorated signature (hint: the key's last 4 bytes).
    pub fn sign_hash(&self, hash: &[u8; 32]) -> Result<DecoratedSignature> {
        let public = self.public().0;
        let signature = self.key.sign(hash).to_bytes();
        Ok(DecoratedSignature {
            hint: SignatureHint([public[28], public[29], public[30], public[31]]),
            signature: Signature(signature.to_vec().try_into().map_err(|_| Error::Xdr)?),
        })
    }
}

impl std::fmt::Debug for Keypair {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "Keypair({}, secret redacted)", self.public())
    }
}

/// A signed anchor transaction, ready to submit.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SignedAnchor {
    pub hash: [u8; 32],
    /// Base64 `TransactionEnvelope` XDR.
    pub envelope_xdr: String,
}

impl SignedAnchor {
    pub fn hash_hex(&self) -> String {
        hex_lower(&self.hash)
    }
}

/// Builds and signs the anchor transaction.
pub fn sign_anchor(
    network: &Network,
    params: &AnchorParams,
    signer: &Keypair,
) -> Result<SignedAnchor> {
    let tx = anchor_transaction(params)?;
    let hash = transaction_hash(network, &tx)?;
    let signature = signer.sign_hash(&hash)?;
    let envelope = TransactionEnvelope::Tx(TransactionV1Envelope {
        tx,
        signatures: vec![signature].try_into().map_err(|_| Error::Xdr)?,
    });
    let bytes = envelope.to_xdr(Limits::none()).map_err(|_| Error::Xdr)?;
    Ok(SignedAnchor {
        hash,
        envelope_xdr: B64.encode(bytes),
    })
}

/// What a checked anchor envelope says.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct CheckedAnchor {
    pub hash: [u8; 32],
    pub params: AnchorParams,
    /// The accepted key whose signature verified.
    pub signed_by: AccountId,
}

/// Decodes a base64 envelope and checks that it is exactly our anchor shape from `issuer`, for
/// `network`, and carries a valid signature (strict Ed25519 verification) from one of `accepted_signers`.
/// Anything else is refused: another shape, a fee bump, a muxed or different source, extra operations,
/// an operation source, other preconditions, a Soroban extension.
pub fn check_anchor_envelope(
    network: &Network,
    envelope_xdr: &str,
    issuer: &AccountId,
    accepted_signers: &[AccountId],
) -> Result<CheckedAnchor> {
    let bytes = B64
        .decode(envelope_xdr.trim())
        .map_err(|_| Error::Shape("not base64"))?;
    let envelope = TransactionEnvelope::from_xdr(&bytes, DECODE_LIMITS)
        .map_err(|_| Error::Shape("not an envelope"))?;
    let TransactionEnvelope::Tx(TransactionV1Envelope { tx, signatures }) = envelope else {
        return Err(Error::Shape("not a v1 transaction envelope"));
    };
    let MuxedAccount::Ed25519(Uint256(source)) = tx.source_account else {
        return Err(Error::Shape("muxed source account"));
    };
    if source != issuer.0 {
        return Err(Error::Shape("source is not the issuer"));
    }
    let [op] = tx.operations.as_slice() else {
        return Err(Error::Shape("not exactly one operation"));
    };
    if op.source_account.is_some()
        || op.body
            != OperationBody::BumpSequence(BumpSequenceOp {
                bump_to: SequenceNumber(0),
            })
    {
        return Err(Error::Shape("operation is not BumpSequence(0)"));
    }
    let Memo::Hash(Hash(memo_hash)) = tx.memo else {
        return Err(Error::Shape("memo is not a hash"));
    };
    let Preconditions::Time(TimeBounds {
        min_time: TimePoint(0),
        max_time: TimePoint(max_time),
    }) = tx.cond
    else {
        return Err(Error::Shape(
            "preconditions are not time bounds [0, max_time]",
        ));
    };
    if tx.ext != TransactionExt::V0 {
        return Err(Error::Shape("transaction extension"));
    }
    let params = AnchorParams {
        source: *issuer,
        sequence: tx.seq_num.0,
        fee: tx.fee,
        max_time,
        memo_hash,
    };
    params
        .validate()
        .map_err(|_| Error::Shape("invalid parameters"))?;
    // Re-derive the transaction from the parameters: the envelope must be exactly our shape.
    if anchor_transaction(&params)? != tx {
        return Err(Error::Shape("unexpected transaction fields"));
    }
    let hash = transaction_hash(network, &tx)?;
    for sig in signatures.as_slice() {
        let Ok(sig_bytes) = <[u8; 64]>::try_from(sig.signature.0.as_slice()) else {
            continue;
        };
        let signature = ed25519_dalek::Signature::from_bytes(&sig_bytes);
        for signer in accepted_signers {
            if sig.hint.0 != signer.0[28..32] {
                continue;
            }
            let Ok(key) = VerifyingKey::from_bytes(&signer.0) else {
                continue;
            };
            if key.verify_strict(&hash, &signature).is_ok() {
                return Ok(CheckedAnchor {
                    hash,
                    params,
                    signed_by: *signer,
                });
            }
        }
    }
    Err(Error::Signature)
}

/// The testnet passphrase, to recognise it; the passphrase in use always comes from configuration.
pub const TESTNET_PASSPHRASE: &str = "Test SDF Network ; September 2015";

/// Only testnet until the owner explicitly approves mainnet (docs/VERIFIED.md). `network` is the
/// configured name; it must agree with the configured passphrase. Every program that talks to the
/// network or signs checks this at start.
pub fn testnet_only(network: &str, passphrase: &str) -> std::result::Result<Network, String> {
    match network {
        "testnet" if passphrase == TESTNET_PASSPHRASE => {
            Network::new(passphrase).map_err(|e| e.to_string())
        }
        "testnet" => Err("STELLAR_NETWORK_PASSPHRASE is not the testnet passphrase".into()),
        "mainnet" => Err(
            "mainnet is not enabled: it needs the owner's explicit approval (docs/VERIFIED.md)"
                .into(),
        ),
        _ => Err("STELLAR_NETWORK must be testnet".into()),
    }
}

pub fn hex_lower(bytes: &[u8]) -> String {
    use std::fmt::Write;
    bytes
        .iter()
        .fold(String::with_capacity(bytes.len() * 2), |mut s, b| {
            let _ = write!(s, "{b:02x}");
            s
        })
}

#[cfg(test)]
mod signers_tests;
#[cfg(test)]
mod tests;
