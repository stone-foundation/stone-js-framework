---
"@stone-js/starters": patch
---

fix(starters): the full-service starters keep their promises about passwords, sessions and ownership

Both `full-service` starters (declarative and imperative) were run end to end, in an empty directory, against a real SQLite file. Four defects reproduced in both twins, and the twins disagreed on three answers. The suites of both starters now hold the fixes, the same suite in each, red before and green after.

**A password hash was returned to any signed-in caller.** `GET /users` and `GET /users/:id` answered the `password` column, the bcrypt hash. The repository returns the stored row, so the fix sits in the services: `UserService` returns a `User` (the new `toUser` drops the hash) and `SecurityService.authenticate` does the same, so `event.getUser()` never carries a hash and a route cannot show one by forgetting to delete it. The update routes no longer return the updated user either. Only `SecurityService` reads the stored hash, to compare it.

**`POST /change-password` stored the new password as typed.** It answered 204, wrote `newPassword` to the `password` column, and then neither the old nor the new password could sign in. The new password is hashed with the same call as `register`, a missing or non-string current password is refused with 401 (it was a 500 from bcrypt), and a missing new password is refused with 400.

**A logged-out token stayed valid until it expired.** Logout set `closedAt` on the session row, and `authenticate` never read the row. It now reads the session the token names and refuses a closed or missing one, so the same token is refused after `POST /logout`, including on `/refresh`.

**Anyone could change anyone's posts, comments and account.** `PATCH /posts/:id` spread the whole body into the update, so a caller could reassign `authorId`, and update and delete had no ownership check on posts, comments or users. `assertOwner` (new, in `app/security/ownership.ts`) is asked by the services, not the routes: a post and a comment are changed by their author only, an account by that user only, anybody else gets 403, and an unknown id gets 404 (it was 204, because the repositories read `lastInsertRowid` where they meant `rowsAffected`). A post is updated through `title` and `content` only, a user through `name` and `email` only, and the avatar is a file name the server chooses for an uploaded file, never a string from the body, because `/users/:id/avatar` serves `public/uploads/<avatar>`. `POST /users` and `PATCH /users/...` no longer take a password from the request, which they stored as typed and printed through the `UserEvent` listeners.

**The twins now answer the same.** Updates, logout, register and change-password answer 204 with no body in both (the imperative starter answered 200, with `noContentHttpResponse`). `.env.example` and `drizzle.config.ts` named `DB_FILE_NAME` while `AppConfiguration` reads `DATABASE_URL`; both now say `DATABASE_URL`. The demo hooks of `Application` printed `event.headers` on every request, which includes the `Authorization` header and so wrote every bearer token to the log; they print header names only.

**`full-react-imperative`: an unknown post answered 500.** The page rendered the right "Page not found" content under the default status. The declarative twin sets 404 with `@PageStatus(404)` on the error page; the function form returns `{ content, statusCode: 404 }`. The test stub of that suite also answered the posts list for any `/posts/...` URL, so it could not tell a missing post from a present one; it now answers 404 as the API does.
