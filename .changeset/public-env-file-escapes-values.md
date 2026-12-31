---
"@stone-js/cli": patch
---

fix(cli): the browser environment file carries every value of `.env.public`, whatever it contains

`environments.js`, the file the browser runs before the application to fill `window.process.env`, was written by pasting the JSON of the variables between two apostrophes: `JSON.parse('{...}')`. A value with an apostrophe (`APP_TITLE="L'équipe"`) ended the string early, a line break or a backslash made the JSON invalid, and in every case the file threw when the browser ran it, so no public variable reached the application and nothing said why.

The JSON text is now written as a JavaScript string literal of its own, so any value goes through to the letter. The file keeps the same shape and the same name, and a project with plain values sees no change.
