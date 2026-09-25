"""Which destinations the scanner may reach. Standard library only (the egress-proxy image
has nothing else installed).

A destination is allowed only if it is a public address on port 80 or 443. The address
lists mirror api/src/ssrf.rs (the API's first-line check at request time), and extend it:
the proxy is the enforcing control, applied to every connection the browser and the
robots.txt fetch make, including every redirect hop and every subresource.
"""

from __future__ import annotations

from ipaddress import IPv4Address, IPv6Address, ip_address, ip_network

ALLOWED_PORTS = frozenset({80, 443})

BLOCKED_V4 = [
    ip_network(n)
    for n in (
        "0.0.0.0/8",  # "this network"
        "10.0.0.0/8",  # private
        "100.64.0.0/10",  # CGNAT (also Alibaba Cloud metadata, 100.100.100.200)
        "127.0.0.0/8",  # loopback
        "169.254.0.0/16",  # link-local, including cloud metadata 169.254.169.254
        "172.16.0.0/12",  # private (also Docker's default bridge networks)
        "192.0.0.0/24",  # IETF protocol assignments (also Oracle Cloud metadata, 192.0.0.192)
        "192.0.2.0/24",  # documentation
        "192.88.99.0/24",  # 6to4 relay anycast (deprecated)
        "192.168.0.0/16",  # private
        "198.18.0.0/15",  # benchmarking
        "198.51.100.0/24",  # documentation
        "203.0.113.0/24",  # documentation
        "224.0.0.0/4",  # multicast
        "240.0.0.0/4",  # reserved, and broadcast
    )
]

BLOCKED_V6 = [
    ip_network(n)
    for n in (
        "::/96",  # unspecified, loopback and IPv4-compatible (deprecated)
        "64:ff9b:1::/48",  # local-use NAT64
        "100::/64",  # discard
        "2001::/23",  # IETF protocol assignments, including Teredo 2001::/32
        "2001:db8::/32",  # documentation
        "3fff::/20",  # documentation
        "5f00::/16",  # SRv6 SIDs
        "fc00::/7",  # unique local (ULA), including AWS metadata fd00:ec2::254
        "fe80::/10",  # link-local
        "fec0::/10",  # site-local (deprecated)
        "ff00::/8",  # multicast
    )
]

_NAT64 = ip_network("64:ff9b::/96")
_SIX_TO_FOUR = ip_network("2002::/16")

# Names that must never be resolved, whatever they resolve to.
_BLOCKED_SUFFIXES = (".localhost", ".local", ".internal", ".intranet", ".lan", ".home.arpa", ".corp")


def is_public_ip(ip: IPv4Address | IPv6Address | str) -> bool:
    ip = ip_address(ip) if isinstance(ip, str) else ip
    if isinstance(ip, IPv6Address):
        if ip.ipv4_mapped is not None:  # ::ffff:a.b.c.d
            return is_public_ip(ip.ipv4_mapped)
        if ip in _NAT64:  # 64:ff9b::a.b.c.d reaches a.b.c.d
            return is_public_ip(IPv4Address(int(ip) & 0xFFFF_FFFF))
        if ip in _SIX_TO_FOUR:  # 2002:AABB:CCDD::/48 reaches A.B.C.D
            return is_public_ip(IPv4Address((int(ip) >> 80) & 0xFFFF_FFFF))
        return not any(ip in n for n in BLOCKED_V6) and ip.is_global
    return not any(ip in n for n in BLOCKED_V4) and ip.is_global


def parse_ip(host: str) -> IPv4Address | IPv6Address | None:
    try:
        return ip_address(host.strip("[]"))
    except ValueError:
        return None


def normalise_host(host: str) -> str:
    return host.strip().rstrip(".").lower()


def hostname_refusal(host: str) -> str | None:
    """Why a host name is refused before any lookup, or None. IP literals are checked as addresses."""
    h = normalise_host(host)
    if not h or len(h) > 253:
        return "invalid host"
    if parse_ip(h) is not None:
        return None if is_public_ip(parse_ip(h)) else "non-public address"
    if "." not in h:  # single-label names are internal (Docker service names, "metadata", ...)
        return "single-label host"
    if h == "localhost" or h.endswith(_BLOCKED_SUFFIXES):
        return "internal host name"
    if any(c.isspace() or c in "/\\@?#%" for c in h):
        return "invalid host"
    return None


def port_refusal(port: int | None) -> str | None:
    return None if port in ALLOWED_PORTS else "port not allowed"


def all_public(addresses: list[str]) -> bool:
    """True only if there is at least one address and every one is public. A mixed answer (a public
    and a private address for one name) is refused: that is how DNS rebinding is usually set up."""
    parsed = [parse_ip(a) for a in addresses]
    return bool(parsed) and all(p is not None and is_public_ip(p) for p in parsed)
