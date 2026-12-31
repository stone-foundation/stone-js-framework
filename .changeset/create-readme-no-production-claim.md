---
"@stone-js/create": patch
---

docs(create): the README no longer calls the generated layout "production-ready"

The README promised a "production-ready structure" for every project the scaffolder writes. Whether an application is ready for production depends on the application and on the release it runs, and the Stone.js stability policy (`STABILITY.md`) says what each release promises, so the README now describes what the structure offers (`stone build`, `stone preview`) and stops short of the promise. Nothing changes in the code or in what the scaffolder writes.
