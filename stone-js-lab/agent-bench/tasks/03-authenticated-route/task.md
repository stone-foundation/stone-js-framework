This is a Stone.js service written with the `define*` helpers rather than decorators. Its packages, including the auth module, are installed.
Add `GET /profile`. Without a valid bearer token it answers 401. With one it answers 200 and `{ "subject": <the sub claim of the token> }`.
Tokens are JWTs signed with HS256, with the secret found in the environment variable `JWT_SECRET`.
`GET /public` keeps answering 200 to everyone.
Make sure `npm test` passes when you are done.
