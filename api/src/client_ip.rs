//! Client IP for rate limiting. Behind Cloudflare Tunnel the peer is always cloudflared, so the
//! real client comes from `CF-Connecting-IP`; that header is trusted only when configured, because
//! nothing but the tunnel can reach the API in production.

use std::net::{IpAddr, SocketAddr};

use axum::http::HeaderMap;

pub fn client_ip(headers: &HeaderMap, peer: SocketAddr, trust_cf: bool) -> IpAddr {
    if trust_cf
        && let Some(ip) = headers
            .get("cf-connecting-ip")
            .and_then(|v| v.to_str().ok())
            .and_then(|v| v.trim().parse::<IpAddr>().ok())
    {
        return ip;
    }
    peer.ip()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn header_only_trusted_when_configured() {
        let mut h = HeaderMap::new();
        h.insert(
            "cf-connecting-ip",
            "203.0.113.9".parse().unwrap_or_else(|_| unreachable!()),
        );
        let peer: SocketAddr = "10.0.0.2:5555".parse().unwrap_or_else(|_| unreachable!());
        assert_eq!(client_ip(&h, peer, true).to_string(), "203.0.113.9");
        assert_eq!(client_ip(&h, peer, false).to_string(), "10.0.0.2");
        h.insert(
            "cf-connecting-ip",
            "not-an-ip".parse().unwrap_or_else(|_| unreachable!()),
        );
        assert_eq!(client_ip(&h, peer, true).to_string(), "10.0.0.2");
    }
}
