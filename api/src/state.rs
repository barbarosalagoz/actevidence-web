use std::sync::Arc;

use sqlx::PgPool;

use crate::{config::Config, ssrf::Resolver};

/// Four pools, four database roles: the public listener can only insert submissions, the engine
/// routes can only execute the queue functions, the staff listener reads for review, and background
/// jobs run as the maintenance role.
#[derive(Clone)]
pub struct AppState {
    pub cfg: Arc<Config>,
    pub public_db: PgPool,
    pub staff_db: PgPool,
    pub maintenance_db: PgPool,
    pub engine_db: PgPool,
    pub http: reqwest::Client,
    pub resolver: Resolver,
}
