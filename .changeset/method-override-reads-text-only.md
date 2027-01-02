---
'@stone-js/http-core': patch
---

**A method override is read only from text (`@stone-js/http-core`).** With `stone.http.allowMethodOverride` on, the method a `POST` asks for is read from the `X-HTTP-Method-Override` header, or from the `$method$` field of the body. The value was converted to a string first, so a parsed body such as `{"$method$":["DELETE"]}` was read as `DELETE`: a one-element list wrote itself as a method name. Only a string names a method now, as the documentation says; a list, an object, a number or a boolean is ignored and the request keeps its method. A string value, a repeated header (its first value wins) and the rule that the override applies to a `POST` only are unchanged.
