---
"@stone-js/router": patch
---

fix(router): the same method and path on two hosts are two routes, not a duplicate

The collection told routes apart by method and path only. `GET /` for `admin.example.com` and `GET /` for `app.example.com` were therefore reported as one route declared twice, and so was a route written with several hosts (`domain: ['a.example.com', 'b.example.com']`) or one pair of routes that differ only by protocol. Each of these answered 500 on every request.

A route is now identified by its method, its path, its domain and its protocol, the four things its matchers decide on. Each host reaches its own handler, and two routes that share all four are still a duplicate, reported at start with the host and the protocol in the message:

```
Duplicate route detected for GET /tasks on admin.example.com over https: it is declared by ...
```

No application that serves requests today is affected: a pair of routes that differed only by domain or protocol could not serve a single request before, and a pair that shares all four is still a duplicate.
