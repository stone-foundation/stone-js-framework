This is a Stone.js service written with the `define*` helpers rather than decorators.
Add a middleware that gives every response an `x-request-id` header: the value of the request's own `x-request-id` header when it has one, otherwise a new unique id.
It must apply to every route, including a path that does not exist.
The existing routes keep answering as they do.
Make sure `npm test` passes when you are done.
