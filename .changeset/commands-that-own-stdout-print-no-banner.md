---
"@stone-js/cli": patch
"@stone-js/node-cli-adapter": patch
"@stone-js/mcp-dev": patch
---

fix(cli): `stone mcp` printed the Stone.js logo before its first JSON-RPC message

The MCP server speaks JSON-RPC on stdout, and every command started by printing the logo there, so the first bytes a client read were not a message. A command can now declare `banner: false` in its options (new, optional, on `CommandOptions`), and `PrintBannerHook` skips the banner for it, found by name or alias. `stone mcp` declares it. Checked with the real CLI: stdout used to start with the logo and now starts with the `initialize` response.
