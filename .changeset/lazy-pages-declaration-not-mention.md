---
"@stone-js/cli": patch
---

fix(cli): a page that shows a decorator as text is not application configuration

With lazy views on, a `.tsx` or `.jsx` file that declares an app-level decorator (`@StoneApp`, `@Browser`, `@UseReact`, `@Configuration`, `@Provider`) must be loaded eagerly, and the build fails naming it when one is found. The check was a text scan: it blanked template literals and comments, then looked for a line that starts with one of those names. A documentation page whose JSX shows a sample as plain text, with a line starting `@StoneApp()` or `@Configuration()`, was flagged as declaring it, so the page was treated as application configuration and the static site build broke. The same went for a line inside a multi-line JSX attribute string or an ordinary string with a line continuation.

`declaresAppLevelDecorator` now parses the file and reads the decorators attached to classes. A declaration is an app-level decorator on a class declaration or a class expression, at any depth: `export class`, `export default class`, `export @StoneApp() class`, several decorators stacked on separate lines, arguments that span lines, a decorator on the same line as `class`. The same words in JSX text, a JSX attribute, a string, a template or a comment are never a declaration. A decorator on a method or a field is not one either.

Every file that the text scan recognised as a declaration is still recognised. Over the 1,822 `.ts`, `.tsx`, `.js` and `.mjs` files of this repository the two approaches agree on all of them. A file that cannot be parsed keeps the behaviour it always had: the text scan.

`declaresAppLevelDecorator` takes an optional second argument, the file name, so a `.ts`, `.tsx` or `.jsx` file is parsed as what it is; `checkAppLevelDecoratorsInTsx` passes it. `findClassDecoratorNames(source, fileName)` is new and lists the decorator names attached to a class.
