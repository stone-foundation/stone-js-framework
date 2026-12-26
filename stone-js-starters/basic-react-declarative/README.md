# Stone.js - Basic starter

Stone.js's basic starter to create react app using declarative API.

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

## Adding the router?

This starter is one file on purpose, and `stone.config.mjs` pins `lazy: false`, so a single `app/Application.tsx` keeps working even with the router.
Before you remove that pin, move the application's own declarations (`@StoneApp`, `@Browser`, `@UseReact`, `@Configuration`, providers) to `app/Application.ts`, a file without JSX, and keep views in `.tsx`: lazy views split the `.tsx` files off, and the application has to load at startup.
What `stone build` says if you skip it, and why: https://stonejs.dev/docs/routing#growing-a-single-file-app
