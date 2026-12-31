# Change Log

## 0.8.21

### Patch Changes

- Updated dependencies [b42d056]
- Updated dependencies [435e526]
- Updated dependencies [6e7d350]
- Updated dependencies [4431dd7]
- Updated dependencies [b918c53]
- Updated dependencies [b3675c0]
- Updated dependencies [f746174]
- Updated dependencies [9294d57]
- Updated dependencies [7f4a492]
- Updated dependencies [6e7d350]
- Updated dependencies [bb70f6c]
- Updated dependencies [6c1b4e1]
- Updated dependencies [6e7d350]
- Updated dependencies [6e7d350]
- Updated dependencies [1fd6b6c]
- Updated dependencies [e57d8bb]
- Updated dependencies [407f9ce]
- Updated dependencies [dde13cf]
- Updated dependencies [bd5c22b]
- Updated dependencies [7bf6614]
- Updated dependencies [fd3d5c0]
  - @stone-js/cli@0.8.21

## 0.8.20

### Patch Changes

- 998a38c: fix(deps): the dependencies that shipped with known advisories are raised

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

- Updated dependencies [998a38c]
- Updated dependencies [e3eaa2d]
  - @stone-js/cli@0.8.20

## 0.8.19

### Patch Changes

- Updated dependencies [de9865b]
  - @stone-js/cli@0.8.19

## 0.8.18

### Patch Changes

- @stone-js/cli@0.8.18

## 0.8.17

### Patch Changes

- @stone-js/cli@0.8.17

## 0.8.16

### Patch Changes

- @stone-js/cli@0.8.16

## 0.8.15

### Patch Changes

- @stone-js/cli@0.8.15

## 0.8.14

### Patch Changes

- Updated dependencies [311d395]
  - @stone-js/cli@0.8.14

## 0.8.13

### Patch Changes

- @stone-js/cli@0.8.13

## 0.8.12

### Patch Changes

- Updated dependencies [03bf130]
- Updated dependencies [4c50bc6]
  - @stone-js/cli@0.8.12

## 0.8.11

### Patch Changes

- Updated dependencies [b2ff332]
- Updated dependencies [b568e53]
  - @stone-js/cli@0.8.11

## 0.8.10

### Patch Changes

- Updated dependencies [f493bc1]
- Updated dependencies [8760d1c]
  - @stone-js/cli@0.8.10

## 0.8.9

### Patch Changes

- Updated dependencies [d47b2ee]
- Updated dependencies [995f2c7]
- Updated dependencies [e149263]
- Updated dependencies [5e01789]
- Updated dependencies [298cff2]
- Updated dependencies [5e01789]
- Updated dependencies [97a6730]
- Updated dependencies [0629318]
- Updated dependencies [d458bc8]
- Updated dependencies [f6d9fe4]
- Updated dependencies [e22c9d5]
- Updated dependencies [2ed390b]
- Updated dependencies [2ed390b]
- Updated dependencies [46572b2]
  - @stone-js/cli@0.8.9

## 0.8.8

### Patch Changes

- @stone-js/cli@0.8.8

## 0.8.7

### Patch Changes

- Updated dependencies [1ffedac]
  - @stone-js/cli@0.8.7

## 0.8.6

### Patch Changes

- @stone-js/cli@0.8.6

## 0.8.5

### Patch Changes

- Updated dependencies [64518fa]
  - @stone-js/cli@0.8.5

## 0.8.4

### Patch Changes

- @stone-js/cli@0.8.4

## 0.8.3

### Patch Changes

- Updated dependencies [2e561e8]
  - @stone-js/cli@0.8.3

## 0.8.2

### Patch Changes

- @stone-js/cli@0.8.2

## 0.8.1

### Patch Changes

- @stone-js/cli@0.8.1

All notable changes to the "Stone.js Create" extension will be documented in this file.

## Unreleased

## [0.1.3](https://github.com/stone-foundation/stone-js/compare/v0.1.2...v0.1.3) (2025-06-14)

### Bug Fixes

- change npm package name to @stone-js/create ([#7](https://github.com/stone-foundation/stone-js/issues/7)) ([1771203](https://github.com/stone-foundation/stone-js/commit/1771203e0fcc7ac133b10b116a575228dff45736))

## [0.1.2](https://github.com/stone-foundation/stone-js/compare/v0.1.1...v0.1.2) (2025-06-14)

### Bug Fixes

- change the repo and npm package name ([#5](https://github.com/stone-foundation/stone-js/issues/5)) ([ec36dc8](https://github.com/stone-foundation/stone-js/commit/ec36dc82e9b3469cbf7da741de979ebe2a5841f8))

## [0.1.1](https://github.com/stone-foundation/stone-js/compare/v0.1.0...v0.1.1) (2025-06-14)

### Bug Fixes

- rename npm package to create-stone ([#3](https://github.com/stone-foundation/stone-js/issues/3)) ([607c42c](https://github.com/stone-foundation/stone-js/commit/607c42c12883c04198db8a40425551b4912ce5c8))

## 0.1.0 (2025-06-14)

### Features

- implement create stone app ([19a19e5](https://github.com/stone-foundation/stone-js/commit/19a19e5e7396a745f7077e01ec665f8c4fe7d3bf))
- major internal restructuring and cleanup ([#1](https://github.com/stone-foundation/stone-js/issues/1)) ([5a50346](https://github.com/stone-foundation/stone-js/commit/5a50346299b8d87db4f45f1cf310c330bd9c18ab))
