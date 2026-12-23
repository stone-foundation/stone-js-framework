---
"@stone-js/starters": patch
---

fix(starters): `POST /register` of the full-service starters takes a name, an email and a password, and nothing else

The public `POST /register` route of `full-service-declarative` and `full-service-imperative` spread the whole request body into the new user row. A request with `{ "name", "email", "password", "avatar": "../../package.json", "id": 4242 }` answered 204 and stored `id = 4242` and that avatar. `GET /users/:id/avatar` joined the stored avatar into `public/uploads/<avatar>`, so anybody who could register and sign in could read a file outside the uploads directory: with `public/uploads` present, the route answered 200 with the `Content-Length` of the application's own `package.json`. A missing field was no better: no password gave a 500 from bcrypt (`Illegal arguments`), no name a 500 from the database, and empty strings were accepted.

`register` now takes `name`, `email` and `password`, each a non-empty string, and answers 400 otherwise (a body with no fields, a number, a list or an object included). The id, the avatar and the dates are never taken from the request. Two other routes had the same defect and are fixed the same way: `POST /posts` and `POST /comments/posts/:id` spread the body into the row, so a caller could choose the id of a post or a comment. The services now take only the title, the content and the author of a post, and the content, the author and the post of a comment.

The avatar route no longer trusts what is stored: `uploadedFilePath` (new, in `app/security/uploads.ts`) accepts only a plain file name, with no separator and neither `.` nor `..`, and anything else, or no avatar, is a 404 (a user without an avatar answered 500 before). No route stores an avatar from a request any more, so this guards a database that older code already filled.

The suites of both starters hold 17 more tests (52 each): the registration of an account with extra fields, seven bad bodies and a request with no body, the ids of a new post and comment, and the avatar route against a stored `../../package.json`, a nested path, backslashes, `..` and an absolute path. Red before, green after, against a real SQLite file and the real kernel.
