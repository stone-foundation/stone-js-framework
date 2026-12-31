# Stone.js - Full starter

Stone.js's full starter to create web app using declarative API.

## Project Setup

```sh
npm install
```

### Compile and Hot-Reload for Development

```sh
npm run dev
```

### Compile and Bundle for Production

```sh
npm run build
```

### Run the Production build

```sh
npm run preview
```

### Run tests

```sh
npm run test
```

### Run tests with coverage

```sh
npm run test:cvg
```

## Database setup

We use Drizzle ORM with SQLite for this starter. To set up the database, run:

```sh
npm run db:setup
```

This will create the necessary tables.

The database is `DATABASE_URL`, `file:local.db` by default. The application reads it (see
`.env.example`), and so does `drizzle.config.ts`, from the environment:
`DATABASE_URL=file:other.db npm run db:setup`.

### Database migrations

To generate a new migration, use:

```sh
npm run db:generate
```

To apply database migrations, use:

```sh
npm run db:migrate
```

For more information on database management, refer to the [Drizzle ORM documentation](https://orm.drizzle.team/docs/).

## What the API promises

The suite in `tests/application.spec.ts` boots the real application against a real SQLite file and
holds these promises:

- A password is stored hashed, by `register` and by `change-password`, and is never returned: no route
  shows the hash. A user created or updated through `/users` never gets a password from the request.
- `POST /register` takes a name, an email and a password, each a non-empty string (`400` otherwise),
  and nothing else: the id, the avatar and the dates are the server's. So are the id and the dates of
  a new post or comment.
- `GET /users/:id/avatar` serves a file from `public/uploads` only: a stored avatar that is not a plain
  file name, or no avatar at all, is a `404`.
- A new post takes a title and a content, and a new comment a content, each a non-empty string: a
  missing field, an empty one, a number, a list or an object is a `400`, and nothing is stored.
- A list route reads its `limit` from the query string and nowhere else: a whole number from 1 to 100,
  and `10` when it is missing or is not a whole number (`abc`, `-5`, `2.5`). A `limit` in the body does
  nothing, and a number above 100 is cut to 100. The `list-users` and `list-sessions` commands take the
  same `--limit`. `GET /` greets the `name` of the query string, cut to 64 characters, and `Stone` when
  there is none.
- A token stops working when its session is closed: after `POST /logout` the same token is refused.
- A session lasts as long as its token: `security.jwt.expiresIn`, in seconds, 3600 by default. A token
  is also refused once the expiry of its session has passed, and signing in again then opens a new
  session.
- Changing the password closes every other session of the user, so whoever held the old password is
  signed out. The session that made the change stays open: the caller stays signed in.
- Only the author updates or deletes a post or a comment, and only a user updates or deletes their own
  account. Somebody else gets `403`, an unknown id gets `404`.
- A post is updated through its title and its content only: the author, the id and the dates are not
  taken from the request.
- Updates, logout, register and change-password answer `204` with no body.
- The demo hooks in `Application` print header names, never header values, and each one runs under
  its own hook name.

## What this starter does not have: roles

Every signed-in user is equal here. That is why `POST /users` is open to any signed-in user: it
creates a profile (a name and an email) with no password, and that account cannot sign in. The
`full-react-declarative` starter has a "New User" page that calls it. A real application adds the
rest: a role on the user (stored and carried in the token), a guard that asks for an `admin` role on
`POST /users` and on every route that acts on other people, and a way for the new user to set a
password. [`@stone-js/authz`](https://www.npmjs.com/package/@stone-js/authz) (RBAC and ABAC) is the
module for the guard.
