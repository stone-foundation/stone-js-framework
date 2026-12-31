# Security Policy

Thank you for helping keep Stone.js and its users safe. This policy covers **all** `@stone-js/*`
packages in this monorepo.

## Supported Versions

We actively maintain and patch the latest release line.

| Version   | Status                                                       |
| --------- | ------------------------------------------------------------ |
| `0.9.x`   | ✅ Actively maintained (patches only)                        |
| `0.8.x`   | ⚠️ Security fixes until 1.0.0 is published, then unsupported |
| `< 0.8.0` | ❌ Unsupported                                               |

Once 1.0.0 is published, the latest `1.x` is the maintained line. Its public API is the one of `0.9.x`.

Please upgrade to the latest release before reporting an issue when possible.

## Reporting a Vulnerability

**Report privately. Never open a public issue for a security problem.**

- GitHub: **Security > Report a vulnerability** on this repository ([open a private report](https://github.com/stone-foundation/stone-js-framework/security/advisories/new)).
- Email: **security.stonejs@stone-foundation.org**
- Subject: `Security Issue: [short description]`
- Include: a description, reproduction steps, affected packages/versions, and (optionally) a
  suggested fix.

We aim to acknowledge reports within 72 hours and to provide a remediation timeline after triage.
Please give us a reasonable window to release a fix before any public disclosure.

## Scope

In scope: all published `@stone-js/*` packages (kernel, adapters, router, http-core, view layers,
CLI). Out of scope: example apps, documentation site content, and third-party dependencies (report
those upstream, but do tell us so we can pin/patch).
