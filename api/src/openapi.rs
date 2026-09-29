//! OpenAPI documents generated from the code. `actevidence-api openapi` writes them to api/openapi/.

use utoipa::{
    Modify, OpenApi,
    openapi::security::{HttpAuthScheme, HttpBuilder, SecurityScheme},
};

use crate::{
    error::ErrorBody,
    routes::{engine, public, staff, verified},
};

#[derive(OpenApi)]
#[openapi(
    info(
        title = "ActEvidence API (public)",
        version = "1",
        description = "Public endpoints, reached through Cloudflare Tunnel. The engine endpoints need a PASETO v4.public token signed with a registered engine key, scoped to one operation and bound to its method and path (docs/ARCHITECTURE.md)."
    ),
    paths(
        public::form_session,
        public::create_review_request,
        public::create_scan_request,
        public::scan_request_status,
        public::healthz,
        public::readyz,
        verified::verify_by_id,
        verified::verify_by_hash,
        engine::claim,
        engine::heartbeat,
        engine::complete,
        engine::fail
    ),
    components(schemas(ErrorBody)),
    modifiers(&EngineAuth)
)]
pub struct PublicApi;

struct EngineAuth;
impl Modify for EngineAuth {
    fn modify(&self, openapi: &mut utoipa::openapi::OpenApi) {
        let components = openapi.components.get_or_insert_with(Default::default);
        components.add_security_scheme(
            "engine",
            SecurityScheme::Http(
                HttpBuilder::new()
                    .scheme(HttpAuthScheme::Bearer)
                    .bearer_format("PASETO v4.public")
                    .build(),
            ),
        );
    }
}

struct StaffAuth;
impl Modify for StaffAuth {
    fn modify(&self, openapi: &mut utoipa::openapi::OpenApi) {
        let components = openapi.components.get_or_insert_with(Default::default);
        components.add_security_scheme(
            "staff",
            SecurityScheme::Http(HttpBuilder::new().scheme(HttpAuthScheme::Bearer).build()),
        );
    }
}

#[derive(OpenApi)]
#[openapi(
    info(title = "ActEvidence API (staff)", version = "1", description = "Staff endpoints. Tailnet-only listener; never exposed publicly."),
    paths(staff::list_leads, staff::set_lead_status, staff::create_engagement, staff::end_engagement,
          staff::list_scan_requests, staff::decide_scan_request, staff::review_queue, staff::review_finding,
          staff::get_report, staff::list_reports, staff::build_report, staff::approve_report, staff::release_report, staff::run_retention, staff::register_engine_credential,
          staff::list_engine_credentials, staff::revoke_engine_credential, staff::list_evidence,
          staff::evidence_content, verified::reserve, verified::upload, verified::status, verified::download,
          verified::revoke, verified::requeue, verified::erase),
    components(schemas(ErrorBody)),
    modifiers(&StaffAuth)
)]
pub struct StaffApi;
