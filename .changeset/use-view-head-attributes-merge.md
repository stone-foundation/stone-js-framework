---
"@stone-js/use-view": patch
---

fix(use-view): `<html>` and `<body>` attributes from the head are merged with the template's, not appended

`applyHeadToHtml` wrote the head's `htmlAttributes` and `bodyAttributes` after whatever the template's opening tag already carried. The framework's own templates say `<html lang="en">`, so a page that set `lang: 'fr'` was served as `<html lang="en" lang="fr">`: a duplicate attribute (invalid HTML), and since a browser keeps the first one, the page's real language was the wrong one. The same happened to every other attribute both sides named, and a `class` on `<body>` was lost entirely.

The attributes are now merged by name, case-insensitively. An attribute the head names replaces the template's value in place; `class` is the exception and combines, template tokens first then the head's, each token once; attributes only the template has are kept; attributes only the head has are added at the end of the tag, written by `serializeAttributes` as before (same name sanitizing, same escaping). The template's quoting (double, single or none) and spacing are left alone for everything the head does not touch, and a `>` inside a quoted value no longer ends the tag early.

A template that has no attribute in common with the head produces exactly the output it did before. The default `lang="en"` in the React templates stays: it is the right default for a page whose head sets nothing, and it is now overridden cleanly by a head that does.

Two related corrections in the same function: the attributes are merged before the head is injected, so text the head carries (an inline script that mentions `<body>`) can no longer be mistaken for the document's own tag, and `<html-x>` is no longer read as `<html>`. The scan of the opening tag is one left-to-right pass with no backtracking, covered by a test with a large hostile template.
