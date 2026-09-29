//! ActEvidence Verified, anchor side (docs/VERIFIED.md, Phase 3): the worker that drives the anchor
//! queue, and its client for the signer's Unix socket. The worker never holds a key.

pub mod config;
pub mod signer_client;
pub mod worker;
