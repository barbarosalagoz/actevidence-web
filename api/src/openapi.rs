//! OpenAPI documents generated from the code. `actevidence-api openapi` writes them to api/openapi/.

use utoipa::{
    Modify, OpenApi,
    openapi::security::{HttpAuthScheme, HttpBuilder, SecurityScheme},
};

use crate::{
    error::ErrorBody,
    routes::{public, staff},
};

#[derive(OpenApi)]
#[openapi(
    info(
        title = "ActEvidence API (public)",
        version = "1",
        description = "Public endpoints, reached through Cloudflare Tunnel."
    ),
    paths(
        public::form_session,
        public::create_review_request,
        public::create_scan_request,
        public::scan_request_status,
        public::healthz,
        public::readyz
    ),
    components(schemas(ErrorBody))
)]
pub struct PublicApi;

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
          staff::get_report, staff::run_retention),
    components(schemas(ErrorBody)),
    modifiers(&StaffAuth)
)]
pub struct StaffApi;
