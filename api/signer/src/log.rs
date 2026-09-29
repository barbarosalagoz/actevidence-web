//! The signing log: one JSON line per new signature, appended to a file (mode 600, in the signer's
//! mode-700 state directory). It holds what was signed, never the key or the signature, and it is the
//! signer's memory across restarts for the rate cap and the one-transaction-per-job rule.

use std::{
    fs::OpenOptions,
    io::Write,
    os::unix::fs::{OpenOptionsExt, PermissionsExt},
    path::{Path, PathBuf},
};

use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct LogEntry {
    pub at: u64,
    pub job_id: String,
    pub sha256: String,
    pub sequence: i64,
    pub fee: u32,
    pub max_time: u64,
    pub tx_hash: String,
}

pub struct SigningLog {
    path: PathBuf,
    entries: Vec<LogEntry>,
}

impl SigningLog {
    /// Opens (or creates) the log and reads every entry. A malformed line is an error: the signer does
    /// not start on a log it cannot account for.
    pub fn open(path: &Path) -> Result<Self, String> {
        let file = OpenOptions::new()
            .create(true)
            .append(true)
            .mode(0o600)
            .open(path)
            .map_err(|e| format!("cannot open the signing log: {}", e.kind()))?;
        let mode = file
            .metadata()
            .map_err(|e| format!("signing log: {}", e.kind()))?
            .permissions()
            .mode();
        if mode & 0o077 != 0 {
            return Err("the signing log must be mode 600".into());
        }
        let text = std::fs::read_to_string(path)
            .map_err(|e| format!("cannot read the signing log: {}", e.kind()))?;
        let mut entries = Vec::new();
        for (i, line) in text.lines().enumerate() {
            let entry: LogEntry = serde_json::from_str(line)
                .map_err(|_| format!("the signing log is malformed at line {}", i + 1))?;
            entries.push(entry);
        }
        Ok(Self {
            path: path.to_owned(),
            entries,
        })
    }

    pub fn entries(&self) -> &[LogEntry] {
        &self.entries
    }

    /// Appends one entry and flushes it to disk before returning.
    pub fn append(&mut self, entry: LogEntry) -> Result<(), String> {
        let line = serde_json::to_string(&entry)
            .map_err(|_| "cannot encode a log entry".to_owned())?
            + "\n";
        let mut file = OpenOptions::new()
            .append(true)
            .open(&self.path)
            .map_err(|e| format!("cannot open the signing log: {}", e.kind()))?;
        file.write_all(line.as_bytes())
            .and_then(|()| file.sync_all())
            .map_err(|e| format!("cannot write the signing log: {}", e.kind()))?;
        self.entries.push(entry);
        Ok(())
    }
}
