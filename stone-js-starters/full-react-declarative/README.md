# Stone.js - Full starter

Stone.js's full starter to create react app using declarative API.

It is a blog dashboard: a React client of a blog API that it does not ship, rendered on the server and in the browser. The home,
login and register pages are public, every other page needs a session, and the pages read their data
from the API (`API_BASE_URL`, `http://localhost:8080` by default; see `.env.example`).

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

The tests boot the real application in memory and send it real HTTP events. They start a small HTTP
server of their own as the blog API, so they need neither a running backend nor the network.

### Run tests with coverage

```sh
npm run test:cvg
```
