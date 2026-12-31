---
"@stone-js/starters": patch
---

fix(starters): the list routes, the pages and the welcome routes read what they mean to read

The starters read `limit` with `event.get('limit', 10)`. `get` is a field lookup (route parameters, then the body, then the query string), and a query string arrives as text, so `?limit=2` was the string `'2'` typed as a number. In the full-service starters that string went straight to the database, which ignored it: `GET /posts?limit=2`, `/users?limit=2` and the four comment and author lists answered every row, whatever the caller asked for and with no upper bound. A `limit` sent in the body of a GET changed the answer as well. In the full-react starters the raw string was written into the URL of the API call, so `?limit=2%26role=admin` reached the API as `limit=2&role=admin`.

Each full starter now has one small helper, `app/helpers/query.ts`, with `parseLimit`: a whole number from 1 to 100, `10` for anything else that is not a whole number (`abc`, `-5`, `2.5`, `1e9`, an empty value, nothing at all). Handlers and pages read it from `event.query` only. The `list-users` and `list-sessions` commands read the options the operator typed, through the same helper, and their `--limit` default is now `10`: it was `false`, which printed every row although the code meant `10`. `list-sessions` no longer types the email as a number.

The welcome routes name the caller from where the value comes from. `full-service-*` read `name` from the query string only, cut to 64 characters, with `Stone` for an empty value. `standard-*` read the path (`/:name?`, as the route says) or the query string, and `basic-react-*` the address, none of them the body or the event metadata. `basic-service-*` and the native starters keep `event.get`: their events are the generic ones, where it is the right accessor.

Each suite gains behavioural tests that fail on the old code: `full-service-*` ask all six list routes for 1, 2 and 50 rows, for the default, for nine kinds of junk, for the bounds, and with a `limit` in the body, and drive both commands through the console adapter; `full-react-*` check the URL each page asks the API for; the welcome tests send a body and a metadata value that must not name the caller.
