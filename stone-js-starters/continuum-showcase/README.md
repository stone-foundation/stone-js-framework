# continuum-showcase

A small React application that shows what a server-rendered page puts in its `<head>`, and how a
component imports a static asset through an alias. It runs on two contexts, **Node HTTP** (server-side
rendering) and the **browser** (hydration), and the same pages serve both. It is a test bed for the
head and Open Graph API, not a tour of every runtime: there is no edge, CLI or agent entry point here.

## What it demonstrates

| Feature | Where |
|---|---|
| Fluent head/meta API (`createHead()`) | `app/pages/HomePage.tsx`, `app/pages/BlogPostPage.tsx` |
| Title template (`%s` plus a suffix) | both pages |
| Open Graph (incl. structured `og:image`) | both pages |
| Twitter card | both pages |
| JSON-LD structured data | both pages |
| Canonical + robots | HomePage |
| Data-driven head from the loader (`handle` then `head`) | BlogPostPage |
| Static-asset import via the `@img` alias | `HomePage.tsx` (`import logo from '@img/logo.svg'`) |
| Asset alias config | `stone.config.mjs` (`assets.aliases`) |
| SSR head serialization | `rendering: 'ssr'` |

## Run

```bash
npm install
npm run dev       # stone dev, the SSR dev server
npm run build     # stone build
npm run preview   # serve the build
```

## Test

```bash
npm test
```

The tests boot the real application in memory with `createTestApp()`, send real HTTP events and read
the HTML back: title, description, canonical, Open Graph, Twitter card, JSON-LD, the logo imported
through `@img`, and a 404. Nothing is mocked.

`stone test` runs its own Vite instance, which does not read `assets.aliases`. `stone.config.mjs`
therefore declares the aliases once and hands the same table to the build (`assets`) and to the test
runner (`test.vitest.alias`). Add an alias in one place and both know it.

## Manual verification checklist

1. `npm run dev`, open `/` and view the source: the `<title>`, the `og:*` and `twitter:*` tags and a
   `<script type="application/ld+json">` are present in the server-rendered HTML.
2. The `@img/logo.svg` import resolves (no build error) and the logo renders.
3. `/blog/hello-world`: the head reflects the post data (`og:type=article`, per-post JSON-LD and
   canonical URL).
