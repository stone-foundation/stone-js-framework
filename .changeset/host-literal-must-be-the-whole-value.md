---
"@stone-js/http-core": patch
---

fix(http-core): junk around a bracketed IPv6 Host is refused, not discarded

`getHostname` looked for a bracketed IPv6 literal anywhere in the `Host` value and kept only what was inside the brackets. `Host: evil.com[::1]`, `Host: [::1]/x` and `Host: [::1]:abc` were therefore accepted and read as `[::1]`, while the same kind of junk around a name (`evil.com/path`) was refused. The literal must now be the whole value, with an optional numeric port, and anything else is a `BadRequestError` like every other malformed host.

`[::1]`, `[2001:db8::1]:8080` and a literal with surrounding spaces are read as before.
