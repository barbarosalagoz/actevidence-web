//! The AI assistant: answers questions about ActEvidence from a curated knowledge file
//! (`content/assistant/knowledge.md`), through the Anthropic Messages API. No transcripts are stored;
//! see docs/ARCHITECTURE.md, "AI assistant".

pub mod anthropic;
pub mod cost;
pub mod prompt;
