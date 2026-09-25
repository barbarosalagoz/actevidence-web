"""ActEvidence Engine: the art50 scanner, the queue worker and the SSRF egress proxy.

The worker talks only to the ActEvidence API (never to the database), drives a sandboxed
Chromium in its own container, and reaches scan targets only through the egress proxy.
See docs/ARCHITECTURE.md. This module stays dependency-free: the egress-proxy image imports it.
"""

__version__ = "0.1.0"
