#![allow(clippy::unwrap_used, clippy::expect_used)]

use super::*;
use stellar_xdr::{
    FeeBumpTransaction, FeeBumpTransactionEnvelope, FeeBumpTransactionExt,
    FeeBumpTransactionInnerTx, MuxedAccountMed25519, TransactionSignaturePayload,
    TransactionSignaturePayloadTaggedTransaction,
};

const VECTORS: &str = include_str!("../../../shared/stellar-anchor-vectors.json");

fn sha(s: &str) -> [u8; 32] {
    Sha256::digest(s.as_bytes()).into()
}

fn issuer_key() -> Keypair {
    Keypair::from_seed(&sha("ActEvidence Verified fixture issuer seed v1"))
}

fn anchor_key() -> Keypair {
    Keypair::from_seed(&sha("ActEvidence Verified fixture anchor key seed v1"))
}

fn testnet() -> Network {
    Network::new("Test SDF Network ; September 2015").unwrap()
}

fn params() -> AnchorParams {
    AnchorParams {
        source: issuer_key().public(),
        sequence: 42,
        fee: 100,
        max_time: 1_790_000_120,
        memo_hash: sha("report"),
    }
}

/// The Stellar SDK's output (tools/fixtures/generate.mjs), reproduced byte for byte.
#[test]
fn reproduces_the_sdk_vectors_byte_for_byte() {
    let doc: serde_json::Value = serde_json::from_str(VECTORS).unwrap();
    let vectors = doc["vectors"].as_array().unwrap();
    assert_eq!(vectors.len(), 2);
    for v in vectors {
        let name = v["name"].as_str().unwrap();
        let network = Network::new(v["network_passphrase"].as_str().unwrap()).unwrap();
        let signer = [issuer_key(), anchor_key()]
            .into_iter()
            .find(|k| k.public().to_strkey() == v["signer"].as_str().unwrap())
            .expect("signer is one of the fixture keys");
        let issuer = AccountId::parse(v["issuer"].as_str().unwrap()).unwrap();
        assert_eq!(issuer, issuer_key().public());
        let mut memo_hash = [0u8; 32];
        memo_hash.copy_from_slice(&hex_decode(v["memo_hash"].as_str().unwrap()));
        let p = AnchorParams {
            source: issuer,
            sequence: v["sequence"].as_str().unwrap().parse().unwrap(),
            fee: u32::try_from(v["fee"].as_u64().unwrap()).unwrap(),
            max_time: v["max_time"].as_str().unwrap().parse().unwrap(),
            memo_hash,
        };
        let tx = anchor_transaction(&p).unwrap();
        assert_eq!(
            B64.encode(tx.to_xdr(Limits::none()).unwrap()),
            v["tx_xdr"],
            "{name}: tx XDR"
        );
        let signed = sign_anchor(&network, &p, &signer).unwrap();
        assert_eq!(signed.hash_hex(), v["tx_hash"], "{name}: hash");
        assert_eq!(signed.envelope_xdr, v["envelope_xdr"], "{name}: envelope");

        // And the SDK's envelope passes our check, signed by the key it names, and by no other.
        let checked = check_anchor_envelope(
            &network,
            v["envelope_xdr"].as_str().unwrap(),
            &issuer,
            &[issuer_key().public(), anchor_key().public()],
        )
        .unwrap();
        assert_eq!(
            (checked.params, checked.signed_by, checked.hash),
            (p, signer.public(), signed.hash)
        );
        let other = if signer.public() == issuer_key().public() {
            anchor_key()
        } else {
            issuer_key()
        };
        assert_eq!(
            check_anchor_envelope(&network, &signed.envelope_xdr, &issuer, &[other.public()]),
            Err(Error::Signature),
            "{name}: only the signing key is accepted"
        );
    }
}

fn hex_decode(s: &str) -> Vec<u8> {
    (0..s.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&s[i..i + 2], 16).unwrap())
        .collect()
}

/// The hash formula, three ways: ours (network id || ENVELOPE_TYPE_TX || tx), the XDR signature payload,
/// and stellar-xdr's own helper.
#[test]
fn transaction_hash_matches_the_signature_payload() {
    let network = testnet();
    let tx = anchor_transaction(&params()).unwrap();
    let ours = transaction_hash(&network, &tx).unwrap();
    let payload = TransactionSignaturePayload {
        network_id: Hash(network.id()),
        tagged_transaction: TransactionSignaturePayloadTaggedTransaction::Tx(tx.clone()),
    };
    let via_payload: [u8; 32] = Sha256::digest(payload.to_xdr(Limits::none()).unwrap()).into();
    assert_eq!(ours, via_payload);
    let env = TransactionEnvelope::Tx(TransactionV1Envelope {
        tx,
        signatures: VecM::default(),
    });
    assert_eq!(ours, env.hash(network.id()).unwrap());
    // Another network, another hash (and so another signature).
    let main = Network::new("Public Global Stellar Network ; September 2015").unwrap();
    assert_ne!(
        ours,
        transaction_hash(&main, &anchor_transaction(&params()).unwrap()).unwrap()
    );
}

use stellar_xdr::VecM;

/// Signs an arbitrary (wrong-shaped) transaction with the issuer key and returns its envelope.
fn signed(tx: Transaction) -> String {
    let network = testnet();
    let hash = transaction_hash(&network, &tx).unwrap();
    let sig = issuer_key().sign_hash(&hash).unwrap();
    let env = TransactionEnvelope::Tx(TransactionV1Envelope {
        tx,
        signatures: vec![sig].try_into().unwrap(),
    });
    B64.encode(env.to_xdr(Limits::none()).unwrap())
}

fn check(envelope: &str) -> Result<CheckedAnchor> {
    let issuer = issuer_key().public();
    check_anchor_envelope(&testnet(), envelope, &issuer, &[issuer])
}

#[test]
fn only_the_exact_shape_is_accepted() {
    let good = anchor_transaction(&params()).unwrap();
    assert!(check(&signed(good.clone())).is_ok());

    let mut t = good.clone();
    t.memo = Memo::None;
    assert_eq!(check(&signed(t)), Err(Error::Shape("memo is not a hash")));

    let mut t = good.clone();
    t.memo = Memo::Return(Hash(sha("report")));
    assert_eq!(check(&signed(t)), Err(Error::Shape("memo is not a hash")));

    let mut t = good.clone();
    t.operations = vec![good.operations[0].clone(), good.operations[0].clone()]
        .try_into()
        .unwrap();
    assert_eq!(
        check(&signed(t)),
        Err(Error::Shape("not exactly one operation"))
    );

    let mut t = good.clone();
    t.operations = vec![Operation {
        source_account: Some(MuxedAccount::Ed25519(Uint256(anchor_key().public().0))),
        body: good.operations[0].body.clone(),
    }]
    .try_into()
    .unwrap();
    assert_eq!(
        check(&signed(t)),
        Err(Error::Shape("operation is not BumpSequence(0)"))
    );

    let mut t = good.clone();
    t.operations = vec![Operation {
        source_account: None,
        body: OperationBody::BumpSequence(BumpSequenceOp {
            bump_to: SequenceNumber(1 << 40),
        }),
    }]
    .try_into()
    .unwrap();
    assert_eq!(
        check(&signed(t)),
        Err(Error::Shape("operation is not BumpSequence(0)"))
    );

    let mut t = good.clone();
    t.cond = Preconditions::None;
    assert!(matches!(check(&signed(t)), Err(Error::Shape(_))));

    let mut t = good.clone();
    t.cond = Preconditions::Time(TimeBounds {
        min_time: TimePoint(5),
        max_time: TimePoint(1_790_000_120),
    });
    assert!(matches!(check(&signed(t)), Err(Error::Shape(_))));

    let mut t = good.clone();
    t.source_account = MuxedAccount::MuxedEd25519(MuxedAccountMed25519 {
        id: 7,
        ed25519: Uint256(issuer_key().public().0),
    });
    assert_eq!(check(&signed(t)), Err(Error::Shape("muxed source account")));

    let mut t = good.clone();
    t.source_account = MuxedAccount::Ed25519(Uint256(anchor_key().public().0));
    assert_eq!(
        check(&signed(t)),
        Err(Error::Shape("source is not the issuer"))
    );

    // A fee bump wrapping a valid anchor is not an anchor envelope.
    let inner = TransactionV1Envelope {
        tx: good.clone(),
        signatures: VecM::default(),
    };
    let bump = TransactionEnvelope::TxFeeBump(FeeBumpTransactionEnvelope {
        tx: FeeBumpTransaction {
            fee_source: MuxedAccount::Ed25519(Uint256(issuer_key().public().0)),
            fee: 1000,
            inner_tx: FeeBumpTransactionInnerTx::Tx(inner),
            ext: FeeBumpTransactionExt::V0,
        },
        signatures: VecM::default(),
    });
    assert_eq!(
        check(&B64.encode(bump.to_xdr(Limits::none()).unwrap())),
        Err(Error::Shape("not a v1 transaction envelope"))
    );

    assert_eq!(check("not base64!"), Err(Error::Shape("not base64")));
    assert_eq!(check("AAAA"), Err(Error::Shape("not an envelope")));
}

#[test]
fn signatures_are_checked_strictly() {
    let network = testnet();
    let s = sign_anchor(&network, &params(), &issuer_key()).unwrap();
    assert!(check(&s.envelope_xdr).is_ok());
    // Another network's passphrase: the signature no longer matches.
    let issuer = issuer_key().public();
    let main = Network::new("Public Global Stellar Network ; September 2015").unwrap();
    assert_eq!(
        check_anchor_envelope(&main, &s.envelope_xdr, &issuer, &[issuer]),
        Err(Error::Signature)
    );
    // One flipped bit anywhere in the signature fails.
    let mut bytes = B64.decode(&s.envelope_xdr).unwrap();
    let last = bytes.len() - 1;
    bytes[last] ^= 1;
    assert_eq!(check(&B64.encode(&bytes)), Err(Error::Signature));
    // No signatures at all.
    let unsigned = TransactionEnvelope::Tx(TransactionV1Envelope {
        tx: anchor_transaction(&params()).unwrap(),
        signatures: VecM::default(),
    });
    assert_eq!(
        check(&B64.encode(unsigned.to_xdr(Limits::none()).unwrap())),
        Err(Error::Signature)
    );
    // Nobody accepted.
    assert_eq!(
        check_anchor_envelope(&network, &s.envelope_xdr, &issuer, &[]),
        Err(Error::Signature)
    );
}

#[test]
fn inputs_are_validated() {
    assert_eq!(Network::new("  "), Err(Error::Passphrase));
    assert!(AccountId::parse("GB5F4MP7IGKHUMEQEFV3VSF3DGSDK4GL5UT62POSVVQVKAIJ62FHQH3U").is_ok());
    for bad in [
        "",
        "gb5f4mp7igkhumeqefv3vsf3dgsdk4gl5ut62posvvqvkaij62fhqh3u",
        "GB5F4MP7IGKHUMEQEFV3VSF3DGSDK4GL5UT62POSVVQVKAIJ62FHQH3V",
    ] {
        assert_eq!(AccountId::parse(bad), Err(Error::Account), "{bad}");
    }
    // A secret seed is not an account.
    let secret = format!(
        "{}",
        stellar_strkey::ed25519::PrivateKey(sha("x")).as_unredacted()
    );
    assert_eq!(AccountId::parse(&secret), Err(Error::Account));
    assert_eq!(
        Keypair::from_secret_strkey(&secret).unwrap().public(),
        Keypair::from_seed(&sha("x")).public()
    );
    assert!(Keypair::from_secret_strkey("SNOTAKEY").is_err());
    for (p, why) in [
        (
            AnchorParams {
                sequence: 0,
                ..params()
            },
            "sequence must be positive",
        ),
        (AnchorParams { fee: 0, ..params() }, "fee must be positive"),
        (
            AnchorParams {
                max_time: 0,
                ..params()
            },
            "max_time is required",
        ),
    ] {
        assert_eq!(anchor_transaction(&p), Err(Error::Params(why)));
    }
}

#[test]
fn debug_output_never_contains_the_secret() {
    let seed = sha("x");
    let secret = format!(
        "{}",
        stellar_strkey::ed25519::PrivateKey(seed).as_unredacted()
    );
    let shown = format!("{:?}", Keypair::from_seed(&seed));
    assert!(!shown.contains(&secret) && !shown.contains(&hex_lower(&seed)));
    assert!(shown.contains("redacted"));
}
