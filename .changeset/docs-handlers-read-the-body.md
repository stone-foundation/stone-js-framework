---
"@stone-js/mcp-dev": patch
---

fix(mcp-dev): the routing skill reads the body and the route parameters the way an event gives them

The skill that `stone mcp` hands to an agent showed `event.get('body')` and `event.get('params').id`. `get(key)` looks for a field named `key` (in the route parameters, the body, the query, the metadata), so the first is `undefined` unless the body happens to have a field called `body`, and the second reads a field called `params`. An agent that copied them wrote handlers that received nothing.

The skill now shows `event.getBody()` for the payload and `event.getParam('id')` for a route parameter, on an `IncomingHttpEvent`.
