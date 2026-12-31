---
"@stone-js/http-core": patch
---

fix(http-core): a precompressed static file is served as the file that was asked for, encoded

Behaviour change: when a client accepts an encoding listed in `stone.http.files.defaultCompressionEncoding`, `StaticFileMiddleware` answers a request for `/app.js` with the compressed copy next to it (`app.js.gz`, `app.js.br`). The copy was sent as a file in its own right: the gzip one with no `Content-Encoding` and the type `application/gzip`, so a browser asking for a script received an archive, and the brotli one with `Content-Encoding: br` but the type `application/octet-stream`, because the type was read from `app.js.br`. The `.gzip` and `.brotli` copies had the same wrong type, and `.gz` is the only extension of the default key that never got a `Content-Encoding`.

A copy that is served for a request which named another file is now that file, encoded:

- `Content-Encoding` is the encoding the key gives for the copy's extension (`'.gz': 'gzip'`, and `'.zst': 'zstd'` if the application adds it).
- `Content-Type` and the filename in `Content-Disposition` are those of the file under the extension (`text/javascript` and `app.js` for `app.js.gz`).
- `Vary: Accept-Encoding` is added, because the same URL is now answered with different bytes to clients that accept different encodings.

A file asked for by its own name is not changed: `/archive.gz` is served as a gzip archive, with no `Content-Encoding`, whatever the client accepts. The fallback of the key, used when the blueprint has none, said `'.gz': 'gz'`; it now says `'gzip'`, which is also what `httpCoreBlueprint` always said.

What the key does is now written on its type: it maps the extension of a compressed copy to the encoding a client has to accept for that copy to be served, and the same name is the `Content-Encoding` sent.

The new tests serve a real directory through the kernel and the Node HTTP adapter, on an ephemeral port, and read the exact headers and the bytes back (decompressing them). Fourteen of them fail on the previous sources.
