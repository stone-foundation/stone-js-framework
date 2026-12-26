---
"@stone-js/cli": patch
"@stone-js/mcp-dev": patch
"@stone-js/node-cli-adapter": patch
---

fix(mcp-dev): `stone mcp` keeps standard output for the protocol, and serves tools declared with a Zod schema

`stone mcp` is an MCP server over stdio: a client reads its standard output line by line and parses each line as JSON-RPC. Two things stood in the way.

**The banner.** The CLI prints its signature banner on stdout before every command, and `stone mcp` was no exception. A client that spawned it read a block of logo and wordmark text (239 bytes) before the first message, which is a parse error in the best case and a server given up on in the worst. `--quiet` did not help: it silences the stderr log, not the banner.

A command can now declare that it reserves standard output, with `reservesStdout: true` in its command options (an optional field, `false` by default). The CLI's banner hook reads that declaration, so the CLI does not need to know which command serves a protocol or which package brings it. `stone mcp` declares it, and prints nothing but JSON-RPC on stdout, under its alias `m` and with or without `--quiet`. Every other command still prints the banner, once. Third-party commands that speak a protocol on stdout can use the same declaration.

**The configuration merge.** `stone.config.mjs` is merged into the builder defaults, and the merge rebuilt every object it met as a plain copy of its own properties. An instance of a class came out of it as a plain object: its data, without its prototype. A Zod schema in a tool's `inputSchema` (`mcpDev.tools`) therefore reached the MCP SDK as "an unrecognized object", and `stone mcp` refused to start with `inputSchema must be a Zod schema or raw shape`. The merge now rebuilds plain objects and arrays only, as before (objects merge recursively, arrays concatenate), and hands everything else over as it is. A schema, a validator or a client declared in `stone.config.mjs` reaches the code that reads it unchanged.

The new tests run the shipped CLI in a real project directory: they send `initialize`, `tools/list` and `tools/call` to `stone mcp` over stdin, check that every byte on stdout is a JSON-RPC message, and call a tool declared with a Zod schema in `stone.config.mjs`. They need the built packages (`pnpm run build:ci`, or `pnpm --filter @stone-js/mcp-dev... --filter @stone-js/cli... run build`).
