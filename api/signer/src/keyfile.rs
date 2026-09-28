//! Loading the anchor key (the same rules as barkeep-arc's key files): from a file only, never from an
//! environment variable; the file must be mode 600 (no group or other bits) inside a directory that is
//! mode 700; its content is one `S...` secret seed; and its public key must be the configured one. The
//! seed is held in zeroized memory and is never printed.

use std::{os::unix::fs::PermissionsExt, path::Path};

use actevidence_stellar::{AccountId, Keypair};
use zeroize::Zeroizing;

/// Refuses to run if the secret was put in the environment (it would leak through /proc and process
/// listings); the file is the only way in.
pub fn refuse_env_secret(env_value: Option<&str>) -> Result<(), String> {
    match env_value {
        None => Ok(()),
        Some(_) => Err(
            "ANCHOR_SIGNING_SECRET is set in the environment: remove it; the key is read from \
             ANCHOR_SIGNING_SECRET_FILE only"
                .into(),
        ),
    }
}

/// A secret seed file is one line of 56 characters; anything much larger is not a key file.
const MAX_KEY_FILE_BYTES: u64 = 256;

pub fn load_keypair(path: &Path, expected: &AccountId) -> Result<Keypair, String> {
    let meta = std::fs::symlink_metadata(path).map_err(|e| format!("key file: {}", e.kind()))?;
    if !meta.file_type().is_file() {
        return Err("the key file must be a regular file (not a link)".into());
    }
    if meta.permissions().mode() & 0o077 != 0 {
        return Err("the key file must be mode 600 (no group or other access)".into());
    }
    if meta.len() > MAX_KEY_FILE_BYTES {
        return Err("the key file is too large to be a secret seed".into());
    }
    let dir = path.parent().ok_or("the key file has no directory")?;
    let dir_mode = std::fs::metadata(dir)
        .map_err(|e| format!("key directory: {}", e.kind()))?
        .permissions()
        .mode();
    if dir_mode & 0o077 != 0 {
        return Err("the key file's directory must be mode 700".into());
    }
    let text = Zeroizing::new(
        std::fs::read_to_string(path).map_err(|e| format!("key file: {}", e.kind()))?,
    );
    // The error never echoes the content.
    let key = Keypair::from_secret_strkey(text.trim())
        .map_err(|_| "the key file does not hold a Stellar secret seed".to_owned())?;
    if &key.public() != expected {
        return Err(format!(
            "the key file holds another key than ANCHOR_SIGNER_PUBLIC_KEY ({expected})"
        ));
    }
    Ok(key)
}
