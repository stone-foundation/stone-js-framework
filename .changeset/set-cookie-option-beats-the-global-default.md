---
"@stone-js/http-core": patch
---

fix(http-core): an option given to `setCookie` beats the application-wide cookie default

Behaviour change: `stone.http.cookie.options`, the attributes applied to every cookie a response sets, was applied over each cookie when the response was prepared, so it overwrote the option a `setCookie` call had given. `response.setCookie('theme', 'dark', { httpOnly: false, path: '/app', maxAge: 60 })` under a default of `{ httpOnly: true, path: '/', maxAge: 3600 }` was sent as `Max-Age=3600; Path=/; HttpOnly`, and nothing said so. It also made `clearCookie` impossible under a default `maxAge`: the `maxAge: -1` that expires a cookie was replaced by the default, and the browser kept the cookie.

The default now fills in only what the call did not give (`{ ...default, ...call }`), cookie by cookie. An option the call set to `false` or `0` still wins, which is how a call turns a default off. An option left `undefined` counts as not given, so `{ secure: undefined }` cannot switch an application-wide `secure: true` off by accident. Applications that set no `stone.http.cookie.options`, and calls that give no option, are not affected.

The new tests prepare a real response the way the kernel does and read the `Set-Cookie` headers back, and send a real request to a real Node HTTP server and parse the headers it receives. Nine of them fail on the previous sources.
