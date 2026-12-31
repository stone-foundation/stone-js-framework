---
"@stone-js/blog-starters": patch
---

fix(blog-starters): the starters follow the behaviour of the code they install

Each starter carried notes and workarounds for what 0.8.20 did, and some of its tests pinned that behaviour. They now describe and test what the code does today:

- `isomorphic-validation`, `openapi-contract`: a request that carries a field named `validatedBody` or `validatedQuery` is refused with a 422 (issue code `reserved`), and the test says so. `openapi-contract` commits the contract the module derives today (no routes of its own, no `HEAD`), and its README says what the server URL looks like.
- `multi-tenant`: the controller's `domain` reaches its routes, a literal host matches on any port, `{tenant}.example.com` captures a parameter, and the same method and path on two hosts is allowed. The README and the tests say so instead of listing workarounds.
- `stateless-auth`: an `auth` route option without `@Auth()` stops the start, and a comment says it.
- `agent-superpowers`: the tests expect `stone_check` and one `stone_routes` entry per method and path. The README documents `stone mcp --init` with an assistant flag, `stone check`, the snapshot read on every call and the arguments of a tool.
- `realtime-chat`: no `@KeyRouting` extractor, no `connectionOf` shim, no throwaway first connection and no `external` entry for `ws`. `app/compat.ts` is empty and can be deleted. The README says what the Redis driver and the client do now.
- `signed-url-uploads`: S3 signs the content type, so a body of another type is refused by storage, and `/complete` still deletes an object whose type is not allowed. The `AWS_REQUEST_CHECKSUM_CALCULATION` line is gone, because the driver builds its client with `requestChecksumCalculation: 'WHEN_REQUIRED'`.
- `spec-driven`: `specs/openapi.json` is regenerated, and the README and `AGENTS.md` drop the 0.8.20 notes.

The index README no longer lists a starter that does not exist (`api-as-tools`) and links the `agent-superpowers` and `spec-driven` articles.
