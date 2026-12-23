---
"@stone-js/starters": patch
---

fix(starters): a post or a comment with no title or no content answers 400, not 500

In `full-service-declarative` and `full-service-imperative`, `POST /posts` and `POST /comments/posts/:id` handed the request body to the database as it came. A post without a title or a content, a comment without a content, a list or an object as a field, or no body at all answered 500 (a `NOT NULL` constraint, or a value the database cannot bind). A number was worse: it answered 200 and was stored as text, and so were empty strings.

The services now take a title and a content (a post) or a content (a comment), each a non-empty string, and throw the same `BadRequestError` that `register` throws otherwise: the route answers 400 with `{ "errors": { "message": "A title and a content are required" } }` (`"A content is required"` for a comment), and stores nothing. The check `isFilled` moves to `app/helpers/input.ts`, shared by `register`, posts and comments.

Each suite gains thirteen tests (168): six bad bodies and a request with no body for a post, five and no body for a comment. They failed on the old code (500 for a missing field, a list or an object; 200 for a number or an empty string) and pass on the new one.
