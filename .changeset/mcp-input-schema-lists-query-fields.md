---
"@stone-js/mcp": patch
---

fix(mcp): a tool announces the arguments its route reads

Behaviour change: `tools/list` now announces more arguments for a route that validates a query or names its body in a map of sources, and it announces the path parameters of a route that validates a bare schema.

An agent only knows what `tools/list` says. A route validating `{ query: Schema }`, or a schema class whose `rules()` answers a map of sources, was announced with its path parameters alone: the agent called it without the query fields, and was told "The given data failed validation." with no field name. The same happened to `{ body: Schema }`, and the other way round a bare `validation: Schema` (the body) was announced without the path parameters, so the agent never learned which organisation or record the call was about and the route then failed to match.

The input schema is now what the route reads, from what the call can deliver. Arguments travel as they always have: path parameters fill the path, and the rest goes in the body for `POST`, `PUT` and `PATCH` and in the query string for any other method. So a tool announces its path parameters plus the fields of the `body` schema, plus the fields of the `query` schema when the method carries no body. A `params` schema refines the description of the path parameters. `required` is the union of the path parameters and the required fields. A `query` schema on a method that carries a body is not announced, because the call has no way to put an argument there; announcing it would promise a field the route never receives.

An application that states `mcp.inputSchema` is unaffected, and so is one with no validation: both keep what they had. An agent that called a tool without the newly announced required fields now learns before the call that they are needed, where it used to be refused after it.
