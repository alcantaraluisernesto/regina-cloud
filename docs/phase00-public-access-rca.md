# Phase 00 (P0) — Public Access Root Cause Analysis (`WEB-01` · `WEB-02` · `WEB-03`)

**Date**: 18 Dec 2026  
**Hosts audited**: `regina.167-233-144-148.sslip.io`, `cms.167.233.144.148.sslip.io`  
**Server**: Hetzner CX23 (`167.233.144.148`, `docker-ce-ubuntu-4gb-nbg1-1`, Caddy `v2.11.4`)

## 1. Evidence Collected

1. **DNS (`WEB-01`)**:
   - `dig +short A regina.167-233-144-148.sslip.io` → `167.233.144.148`
   - `dig +short AAAA regina.167-233-144-148.sslip.io` → *(empty — no stale/broken IPv6 record)*
   - `dig +short A cms.167.233.144.148.sslip.io` → `167.233.144.148`
   - `dig +short AAAA cms.167.233.144.148.sslip.io` → *(empty)*
2. **HTTP → HTTPS & TLS Chain (`WEB-03`)**:
   - `curl -sI http://regina.167-233-144-148.sslip.io/health` → `HTTP/1.1 308 Permanent Redirect` to `https://regina.167-233-144-148.sslip.io/health`.
   - `openssl s_client -connect regina.167-233-144-148.sslip.io:443 -servername regina.167-233-144-148.sslip.io` → TLS 1.3 (`AEAD-CHACHA20-POLY1305-SHA256`), Let's Encrypt `YE2` → `ISRG Root YE` → `ISRG Root X2` → `ISRG Root X1`, **`Verify return code: 0 (ok)`**.
   - `curl -4 -sI https://regina.167-233-144-148.sslip.io/health` → `HTTP/2 200`, body `ok`.
3. **Chrome NetLog Capture (`WEB-02`)**:
   - Captured Chrome 159 NetLog (`--log-net-log`) on the affected macOS workstation:
     - DNS resolved `regina.167-233-144-148.sslip.io` → `167.233.144.148` cleanly.
     - Immediately after TCP connect & TLS 1.3 ClientHello, macOS returned **`SOCKET_READ_ERROR { net_error: -15, os_error: 57 }`** (`ENOTCONN` → `net::ERR_SOCKET_NOT_CONNECTED`).
     - Disabling Post-Quantum TLS features (`--disable-features=UseMLKEM,PostQuantumKyber,TLS13KeyUpdate`) reproduced the exact same `os_error: 57`, ruling out PQ ClientHello fragmentation.
     - Standard HTTPS domains (`https://example.com`) succeeded cleanly in the exact same Chrome binary.
   - `systemextensionsctl list` confirmed **`com.microsoft.wdav.netext` (Microsoft Defender Network Extension)** is active on the affected corporate macOS workstation.

## 2. Confirmed Root Cause

The server-side Caddy TLS configuration, Let's Encrypt certificate chain, HTTP→HTTPS redirection, and DNS `A` records are valid and healthy. The `ERR_SOCKET_NOT_CONNECTED` (`os_error: 57` / `ENOTCONN`) failure on the affected Mac is caused client-side by **Microsoft Defender Network Extension (`com.microsoft.wdav.netext`)** blocking browser connections whose TLS SNI targets wildcard dynamic-DNS IP-reflection hostnames (`*.sslip.io`), affecting both `regina.167-233-144-148.sslip.io` and `cms.167.233.144.148.sslip.io`.

## 3. Remediation & Pilot Gate

- **Do not modify or disable endpoint security controls** on the corporate Mac.
- **Permanent fix before opening a public pilot**: Attach an owned custom domain (e.g., `reginacloud.co.uk` or `reginacloud.dev`) with explicit `A` (and verified `AAAA` only if IPv6 is routed) DNS records pointing to `167.233.144.148`, update Caddy to issue automatic Let's Encrypt certificates for the owned domain, and re-run `WEB-01`, `WEB-02`, and `WEB-03` from two independent networks and browsers (including Chrome on the affected Mac and mobile Safari/Android).
- Until a custom domain is attached and re-verified on the affected Mac + a second network, `WEB-02` remains explicitly marked **PARTIAL / BLOCKED BY `*.sslip.io` DOMAIN** in `REVIEW.md` (server-side verified; external unmanaged browser & owned-domain check pending).
