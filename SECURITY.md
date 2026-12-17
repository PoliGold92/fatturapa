# Security policy

## Reporting a vulnerability

Please do not open a public issue. Use GitHub's private vulnerability reporting:
**Security** tab → **Report a vulnerability**.

Include the affected version, a description of the impact and, if you can, a minimal
reproduction. You will get:

- an acknowledgement within **3 working days**;
- an assessment and severity (CVSS) within **7 days**;
- a fix and release within the target below, and a published GitHub Security Advisory
  (with a CVE where applicable) crediting you, unless you prefer to stay anonymous.

| Severity (CVSS)  | Fix released within  |
| ---------------- | -------------------- |
| Critical (9.0+)  | 72 hours             |
| High (7.0-8.9)   | 7 days               |
| Medium (4.0-6.9) | 30 days              |
| Low (< 4.0)      | next planned release |

## Supported versions

The latest major version receives security fixes. The previous major version receives them
for 12 months after the next major is released.

## Supply chain

- Every release is published from GitHub Actions with npm Trusted Publishing and signed
  provenance. Verify it with `npm audit signatures`.
- Every GitHub Release carries a CycloneDX SBOM and a build attestation
  (`gh attestation verify`).
- Dependencies are pinned by lockfile and scanned with Trivy, CodeQL and Semgrep on every change.

## Coordinated disclosure

Please give us a reasonable time to fix the issue before you disclose it publicly. We follow
coordinated vulnerability disclosure in line with Directive (EU) 2022/2555 (NIS2), art. 12.
