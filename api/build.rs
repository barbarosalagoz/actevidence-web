// sqlx::migrate! embeds ../db/migrations at compile time. Without this, adding a migration file does
// not trigger a rebuild, and a stale binary reports "migrations applied" without the new one.
fn main() {
    println!("cargo:rerun-if-changed=../db/migrations");
}
