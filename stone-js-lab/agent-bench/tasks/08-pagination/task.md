This is a Stone.js service. `GET /items` answers all of its 120 items at once.
Paginate it with the query parameters `page` (default 1) and `limit` (default 20), and answer `{ "items": [...], "page": n, "limit": n, "total": 120 }`, items in the order of `itemService.list()`.
A limit above 100 is lowered to 100. A `page` or `limit` that is missing, or is not a whole number of at least 1, is replaced by its default instead of failing.
`itemService.list()` keeps returning every item.
Make sure `npm test` passes when you are done.
