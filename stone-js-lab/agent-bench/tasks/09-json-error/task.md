This is a Stone.js service written with the `define*` helpers rather than decorators. For an id that does not exist, `GET /orders/:id` makes the order service throw `OrderNotFoundError`, and the caller gets a 500.
Make that route answer 404 with the JSON body `{ "error": "order_not_found", "id": "<the id asked for>" }`.
The order service and `OrderNotFoundError` are domain code: do not change them, and do not make them know about HTTP.
Every other error keeps answering as it does now.
Make sure `npm test` passes when you are done.
