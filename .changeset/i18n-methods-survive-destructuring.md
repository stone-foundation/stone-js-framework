---
"@stone-js/i18n": patch
---

fix(i18n): the methods of I18nManager keep working when they are taken out of the service

`I18nManager` is documented and typed (`II18n`) as a bag of functions: `t`, `has`, `number`, `date` and the others are declared as function properties, and the natural way to use a translator is to take what you need out of it: `const { t } = i18n`, or `const translate = i18n.t`. The methods were plain prototype methods that nothing bound, so the function handed over had lost its `this` and the first call failed with `Cannot read properties of undefined (reading 'i18next')` (`t`, `has`) or `(reading 'getLocale')` (`number`, `date`, ...), an error that names neither the method nor the file at fault. A measured run on the version before this change: all fifteen public methods throw when called this way.

Every public method of the service (`t`, `has`, `getLocale`, `setLocale`, `forLocale`, `loadLocale`, `addResources`, `number`, `compact`, `currency`, `percent`, `dir`, `date`, `relativeTime`, `list`) is now bound to its instance when the instance is built, including the request-bound clone `forLocale()` returns. A destructured `t` from a request translator stays on that request's locale, and one taken from the shared instance still follows `setLocale`, because it reads the active locale when it is called.

Nothing that worked before changes: a call made on the instance behaves as it did, and a call that used to throw now answers. The README says that the methods can be taken out of the service.

The new tests take every public method out of a real service and call it, compare the result with the call made on the instance, check that a request translator stays bound to its locale, and fail when a new public method is added without being bound.
