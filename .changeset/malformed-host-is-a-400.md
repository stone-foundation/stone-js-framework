---
"@stone-js/http-core": patch
"@stone-js/node-http-adapter": patch
"@stone-js/gcp-cloud-functions-http-adapter": patch
"@stone-js/alibaba-fc-http-adapter": patch
---

fix(http): a Host header that is not a host answers 400, not 500

`Host: ex ample`, `Host: [`, `Host: a b:80`, an empty `Host` or `Host: evil.com/path` answered `500 Internal Server Error`. The request was refused for the right reason: `getHostname` of `@stone-js/http-core` already rejected them with a `BadRequestError`. The error reached the adapter's error handler without a status, so every one of them was taken for an internal error. No handler ran, and a client that sent something malformed was told the server had failed, which monitoring and retries read as an outage.

`BadRequestError` now declares `statusCode = 400`, the same way `HttpError` carries its own status. The error handlers of the Node HTTP and the Google Cloud Functions adapters read it (they only read `error.cause.status` before, which is what a body that cannot be parsed carries, and still do). The AWS Lambda, Tencent SCF, Alibaba FC, Azure Functions and Fetch handlers already read `error.statusCode`, so a `BadRequestError` answers 400 there too.

The Alibaba FC adapter put the `host` header into the URL as it came: `evil.com/path` became `evil.com`, `user@evil.com` kept its credentials, and `ex ample` threw a `TypeError`. It now applies the same check as the other HTTP adapters and refuses all of them with a 400.

A valid Host is untouched: a name or an IPv4 address with or without a port, an IPv6 literal such as `[::1]:8080`, any letter case.
