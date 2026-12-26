---
"@stone-js/use-react": patch
---

fix(use-react): a page written with `definePage` shows up when the views are lazy

Views are lazy by default (`stone.builder.lazy` is `true`). For a page written with the imperative API (`definePage`, `definePageLayout`, `defineErrorPage`, `defineAdapterErrorPage`), the lazy registry the build writes loaded the view file and returned the blueprint the file exports, instead of the module the blueprint holds (the factory or the class you wrote). A blueprint is not a component, so the runtime found nothing to render and fell back to an empty `<div></div>`, without an error.

What you saw, with the standard imperative starter and no change to it:

- In a client-side build, a blank page. The same build with `lazy: false` showed the page.
- In a server-rendered build, the page appeared, then disappeared as soon as the client took over (React reported a hydration mismatch, error #418).
- A layout or an error page was silently skipped for the same reason.

Each lazy entry now loads the view file and reads the module off the blueprint at the place the eager registry reads it from, for pages, layouts, error pages and adapter error pages. The blueprint is all a view file has to export: the factory or the class does not need to be exported. Pages written with decorators were not affected and are unchanged.

If a build of yours looked blank and you turned lazy loading off to get around it, you can turn it back on.
