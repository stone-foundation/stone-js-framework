---
"@stone-js/node-http-adapter": patch
"@stone-js/use-react": patch
---

fix(node-http-adapter,use-react): the address an application declares is the address that is bound, announced and crawled

Reported on the website, whose server declares `@NodeHttp({ default: true, url: 'http://127.0.0.1:8080' })`: the address "is not taken into account". The declaration itself was honoured (a built server bound exactly `127.0.0.1`), so the report is not about the blueprint. It is about what happens around the bound address, and three places did not follow it.

**`stone build --ssg` crawled `localhost` whatever the server declared.** The crawler took the port from the server's announcement and the host from `stone.adapter.url` in the CLI's own blueprint. The CLI never evaluates the application and its current adapter is the console one, so that value is always the default `http://localhost:8080`. A server bound to `127.0.0.1` was therefore crawled at `localhost:<port>`, which is `::1` first on an IPv6-first machine where nothing listens: the build failed with `fetch failed` against a healthy server. Measured on the website with `NODE_OPTIONS=--no-network-family-autoselection`, which removes the second chance on the other address family: `SSG failed to reach the SSR server at http://localhost:8123/blog`, and after the fix 138 routes pre-rendered against `127.0.0.1:8123`. The crawler now reads the whole announcement (scheme, host, port), through terminal colour codes, IPv6 brackets and a protocol-default port. The CLI default remains only as the fallback for a server that announces nothing.

**An IPv6 address could not be declared.** `new URL('http://[::1]:8080').hostname` is `[::1]`, and the brackets went to `server.listen`, which asked `getaddrinfo` to resolve a host called `[::1]`: the application died at start with `ENOTFOUND`. The same brackets kept `[::]` from being recognised as "every interface". `HOST=::` and `HOST=::1` were read and silently changed nothing, because a URL's `hostname` setter ignores an unbracketed IPv6 address.

**The announcement did not say where the server answers.** Port `0` ("any free port") was announced as `:0`. A server bound to `0.0.0.0` (what `PORT` alone selects) was announced as `localhost`, which is not reachable where `localhost` is `::1` first, since `0.0.0.0` answers IPv4 only: it now says `127.0.0.1`. And the scheme came from the URL rather than from `isSsl`, so a URL written `https:` on a plain server announced `https://`.

Not changed, by design: `stone dev` and `stone preview` for a React application run Vite's own servers, not the Node adapter, so `url` does not apply to them. They are configured under `vite.server` and `vite.preview` in `stone.config.mjs`. The README of the adapter now says so, next to the rules for where the server listens (a declaration wins, `PORT` and `HOST` apply only to the default).

Behavioural tests open real sockets (a declared IPv4 address, IPv6 literals, port 0, the wildcard, the scheme) and the crawl test runs a real server, a real child process and a real `fetch` with the second address family disabled. Each fails on the previous code.
