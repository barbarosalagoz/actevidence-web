//! First-line SSRF checks for scan requests. The engine's egress proxy (P3) is the enforcing control;
//! this rejects obviously unsafe targets before anything is stored or queued.

use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};
use std::time::Duration;

use url::{Host, Url};

#[derive(Debug, PartialEq, Eq)]
pub enum Rejection {
    InvalidUrl,
    Scheme,
    Credentials,
    Port,
    Host,
    NonPublicAddress,
    Unresolvable,
}

/// Addresses the scanner must never reach: private, loopback, link-local (incl. cloud metadata),
/// CGNAT, multicast, documentation, benchmarking, reserved, and their IPv6 counterparts.
pub fn is_public_ip(ip: IpAddr) -> bool {
    match ip {
        IpAddr::V4(v4) => is_public_v4(v4),
        IpAddr::V6(v6) => is_public_v6(v6),
    }
}

fn is_public_v4(ip: Ipv4Addr) -> bool {
    let [a, b, c, _] = ip.octets();
    !(ip.is_unspecified()
        || ip.is_loopback()
        || ip.is_private()
        || ip.is_link_local()
        || ip.is_broadcast()
        || ip.is_multicast()
        || ip.is_documentation()
        || a == 0
        || (a == 100 && (64..=127).contains(&b)) // CGNAT 100.64/10
        || (a == 192 && b == 0 && c == 0) // IETF 192.0.0/24
        || (a == 198 && (b == 18 || b == 19)) // benchmarking 198.18/15
        || a >= 240) // reserved 240/4
}

fn is_public_v6(ip: Ipv6Addr) -> bool {
    if let Some(v4) = ip.to_ipv4_mapped() {
        return is_public_v4(v4);
    }
    let s = ip.segments();
    let embedded_v4 =
        |hi: u16, lo: u16| Ipv4Addr::new((hi >> 8) as u8, hi as u8, (lo >> 8) as u8, lo as u8);
    if s[0] == 0x0064 && s[1] == 0xff9b {
        return is_public_v4(embedded_v4(s[6], s[7])); // NAT64 64:ff9b::/96
    }
    if s[0] == 0x2002 {
        return is_public_v4(embedded_v4(s[1], s[2])); // 6to4
    }
    !(ip.is_unspecified()
        || ip.is_loopback()
        || ip.is_multicast()
        || (s[0] & 0xfe00) == 0xfc00 // unique local fc00::/7
        || (s[0] & 0xffc0) == 0xfe80 // link-local fe80::/10
        || (s[0] & 0xffc0) == 0xfec0 // site-local (deprecated) fec0::/10
        || (s[0] == 0x2001 && s[1] == 0x0db8) // documentation
        || (s[0] == 0x0100 && s[1] == 0 && s[2] == 0 && s[3] == 0) // discard 100::/64
        || s[0..6] == [0, 0, 0, 0, 0, 0]) // IPv4-compatible (deprecated) and similar
}

/// Resolves a host to addresses. `Static` lets tests run without touching the network.
#[derive(Clone)]
pub enum Resolver {
    System,
    Static(std::sync::Arc<std::collections::HashMap<String, Vec<IpAddr>>>),
}

impl Resolver {
    pub async fn resolve(&self, host: &str) -> Option<Vec<IpAddr>> {
        match self {
            Resolver::System => {
                let lookup = tokio::net::lookup_host((host, 443));
                match tokio::time::timeout(Duration::from_secs(3), lookup).await {
                    Ok(Ok(addrs)) => Some(addrs.map(|a| a.ip()).collect()),
                    _ => None,
                }
            }
            Resolver::Static(map) => map.get(host).cloned(),
        }
    }
}

/// Validates a scan target. Returns the normalised URL and its lowercase host.
pub async fn check_target(raw: &str, resolver: &Resolver) -> Result<(Url, String), Rejection> {
    if raw.len() > 2048 {
        return Err(Rejection::InvalidUrl);
    }
    let candidate = if raw.contains("://") {
        raw.to_owned()
    } else {
        format!("https://{raw}")
    };
    let url = Url::parse(&candidate).map_err(|_| Rejection::InvalidUrl)?;
    if !matches!(url.scheme(), "http" | "https") {
        return Err(Rejection::Scheme);
    }
    if !url.username().is_empty() || url.password().is_some() {
        return Err(Rejection::Credentials);
    }
    if let Some(port) = url.port()
        && port != 80
        && port != 443
    {
        return Err(Rejection::Port);
    }
    let host = match url.host() {
        Some(Host::Domain(d)) => d.trim_end_matches('.').to_lowercase(),
        // IP-literal targets are refused outright: scans are for public websites by name.
        Some(Host::Ipv4(_)) | Some(Host::Ipv6(_)) | None => return Err(Rejection::Host),
    };
    if !host.contains('.')
        || host.len() > 253
        || host.ends_with(".local")
        || host.ends_with(".internal")
        || host == "localhost"
        || host.ends_with(".localhost")
    {
        return Err(Rejection::Host);
    }
    let addrs = resolver
        .resolve(&host)
        .await
        .ok_or(Rejection::Unresolvable)?;
    if addrs.is_empty() {
        return Err(Rejection::Unresolvable);
    }
    if !addrs.into_iter().all(is_public_ip) {
        return Err(Rejection::NonPublicAddress);
    }
    Ok((url, host))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashMap;

    fn ip(s: &str) -> IpAddr {
        s.parse().unwrap_or(IpAddr::V4(Ipv4Addr::UNSPECIFIED))
    }

    #[test]
    fn blocks_non_public_ranges() {
        for bad in [
            "127.0.0.1",
            "10.1.2.3",
            "172.16.0.1",
            "192.168.1.1",
            "169.254.169.254",
            "100.64.0.1",
            "0.0.0.0",
            "224.0.0.1",
            "255.255.255.255",
            "192.0.2.10",
            "198.18.0.1",
            "240.0.0.1",
            "192.0.0.8",
            "::1",
            "::",
            "fd00::1",
            "fe80::1",
            "ff02::1",
            "2001:db8::1",
            "::ffff:127.0.0.1",
            "::ffff:169.254.169.254",
            "64:ff9b::a9fe:a9fe",
            "2002:c0a8:0101::1",
            "fec0::1",
            "fd00:ec2::254",
        ] {
            assert!(!is_public_ip(ip(bad)), "{bad} must be blocked");
        }
        for good in [
            "93.184.216.34",
            "1.1.1.1",
            "2606:4700:4700::1111",
            "::ffff:93.184.216.34",
            "64:ff9b::5db8:d822",
        ] {
            assert!(is_public_ip(ip(good)), "{good} must be allowed");
        }
    }

    #[tokio::test]
    async fn target_checks() {
        let r = Resolver::Static(std::sync::Arc::new(HashMap::from([
            ("example.com".to_owned(), vec![ip("93.184.216.34")]),
            (
                "rebind.example".to_owned(),
                vec![ip("93.184.216.34"), ip("10.0.0.5")],
            ),
            ("metadata.example".to_owned(), vec![ip("169.254.169.254")]),
        ])));
        assert_eq!(
            check_target("example.com", &r).await.map(|(_, h)| h),
            Ok("example.com".into())
        );
        assert_eq!(
            check_target("https://example.com:443/chat", &r)
                .await
                .map(|(_, h)| h),
            Ok("example.com".into())
        );
        assert_eq!(
            check_target("ftp://example.com", &r).await.err(),
            Some(Rejection::Scheme)
        );
        assert_eq!(
            check_target("https://u:p@example.com", &r).await.err(),
            Some(Rejection::Credentials)
        );
        assert_eq!(
            check_target("https://example.com:8443", &r).await.err(),
            Some(Rejection::Port)
        );
        assert_eq!(
            check_target("http://169.254.169.254/latest", &r)
                .await
                .err(),
            Some(Rejection::Host)
        );
        assert_eq!(
            check_target("http://[::1]/", &r).await.err(),
            Some(Rejection::Host)
        );
        assert_eq!(
            check_target("localhost", &r).await.err(),
            Some(Rejection::Host)
        );
        assert_eq!(
            check_target("printer.local", &r).await.err(),
            Some(Rejection::Host)
        );
        assert_eq!(
            check_target("rebind.example", &r).await.err(),
            Some(Rejection::NonPublicAddress)
        );
        assert_eq!(
            check_target("metadata.example", &r).await.err(),
            Some(Rejection::NonPublicAddress)
        );
        assert_eq!(
            check_target("nowhere.example", &r).await.err(),
            Some(Rejection::Unresolvable)
        );
        assert!(check_target("javascript:alert(1)", &r).await.is_err());
        assert_eq!(
            check_target("file:///etc/passwd", &r).await.err(),
            Some(Rejection::Scheme)
        );
    }
}
