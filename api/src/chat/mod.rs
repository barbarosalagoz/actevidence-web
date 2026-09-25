//! The AI assistant: answers questions from the site's own published content, through the Anthropic
//! Messages API. No transcripts are stored; see docs/ARCHITECTURE.md, "AI assistant".

pub mod anthropic;
pub mod cost;
pub mod prompt;
