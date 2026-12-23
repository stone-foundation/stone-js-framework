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
- A token stops working when its session is closed: after `POST /logout` the same token is refused.
- Only the author updates or deletes a post or a comment, and only a user updates or deletes their own
  account. Somebody else gets `403`, an unknown id gets `404`.
- A post is updated through its title and its content only: the author, the id and the dates are not
  taken from the request.
- Updates, logout, register and change-password answer `204` with no body.
- The demo hooks in `Application` print header names, never header values.
