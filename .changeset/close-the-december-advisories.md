---
"@stone-js/cli": patch
"@stone-js/create": patch
"@stone-js/filesystem": patch
"@stone-js/use-react": patch
"@stone-js/use-react-native": patch
"@stone-js/aws-lambda-http-adapter": patch
"@stone-js/gcp-cloud-functions-http-adapter": patch
"@stone-js/node-http-adapter": patch
"@stone-js/tencent-scf-http-adapter": patch
"@stone-js/i18n": patch
"@stone-js/notifications": patch
"@stone-js/mcp-dev": patch
---

fix(deps): the dependencies that shipped with known advisories are raised

Advisories have been published against versions that the packages and the lockfiles pinned. The ones
that reach an application or a developer's machine through a published package are fixed here.

- **`@stone-js/cli`**: `simple-git` 3 to 4 (critical: the unsafe-operation guard did not block every
  way of running a command through Git configuration), `vite` to 6.4.6 (critical: the development
  server could be reached over the network and made to run code), `cross-spawn` to 7.1.1 and `glob`
  to 15. `simple-git` 4 no longer has a default export, so the CLI imports `{ simpleGit }`; the
  scaffolder is now tested against a real `git`, not a stub that would accept any export.
- **`@stone-js/aws-lambda-http-adapter`, `gcp-cloud-functions-http-adapter`, `node-http-adapter`,
  `tencent-scf-http-adapter`**: `proxy-addr` to 2.0.8 (critical: an IPv4-mapped IPv6 address let a
  client spoof the address the application trusts).
- **`@stone-js/use-react`**: `vite` 6.4.6, `browserslist` 4.28.7 and `glob` 15.
- **`@stone-js/i18n`**: `i18next` 25 to 26.3.4 (prototype corruption in `deepExtend`) and `glob` 15.
  i18next 26 removed `initImmediate` and `showSupportNotice`; the manager asks for `initAsync: false`
  and no longer needs the notice option. The instance is still ready and silent when `create()`
  returns.
- **`@stone-js/notifications`**: the development dependency moves to `nodemailer` 10.1.4. The peer
  range accepts `^9.1.1 || ^10.1.4`: nodemailer 10 needs Node 20, and the package still supports
  Node 18. The nodemailer 9 line has no fix for several advisories, so an application that can run
  Node 20 should use 10. The tests now talk to the real library over a socket.
- **`@stone-js/mcp-dev`**: `@modelcontextprotocol/sdk` 1.32 (six advisories: tasks not tied to their
  session, an unbounded request, bearer tokens accepted from another issuer, credentials sent to an
  unverified server) and `zod` 4. A tool's `inputSchema` is typed `ZodRawShapeCompat`, so a shape
  written with Zod 3 or Zod 4 is accepted.
- **`@stone-js/filesystem`**, **`@stone-js/create`**, **`@stone-js/use-react-native`**: `glob` 15 and
  `cross-spawn` 7.1.1.

The test toolchain moves to Vitest 4, whose `tinypool` replaces a version with a critical
prototype-pollution flaw. Transitive packages without a patched release in their own major are raised
through `pnpm.overrides`.

TypeDoc accepts TypeScript up to 6.0. The website and the scaffolder declared none, so pnpm installed
the latest one for their peers, 7.0.2, and the website build failed on `ts.SyntaxKind`. Both now
declare `^5.9.3`.
