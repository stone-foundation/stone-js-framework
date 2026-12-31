import { EventHandler, Get, Post } from '@stone-js/router'
import { IncomingHttpEvent, JsonHttpResponse } from '@stone-js/http-core'
import { JwtClaims, requireAuth, requireScopes } from '@stone-js/auth'

/**
 * TaskController
 *
 * The same guards as route middleware. They are plain functions, so they fail closed: without a
 * verified token they answer 401, with a token that lacks a scope they answer 403.
 *
 * Nothing is stored. The framework keeps no state between events, so a real app reads and writes
 * tasks in a store of its own; the handlers below only show who is calling and what they may do.
 */
@EventHandler('/tasks')
export class TaskController {
  /** Any authenticated caller. 401 when anonymous. */
  @Get('/', { middleware: [requireAuth()] })
  list (event: IncomingHttpEvent): { owner: string | undefined, tasks: unknown[] } {
    const user = event.getUser<JwtClaims>()
    return { owner: user.sub, tasks: [] } // read your own store here
  }

  /** A write: 401 when anonymous, 403 without the `tasks:write` scope. */
  @Post('/', { middleware: [requireScopes('tasks:write')] })
  @JsonHttpResponse(201)
  create (event: IncomingHttpEvent): { created: string, by: string | undefined } {
    const user = event.getUser<JwtClaims>()
    const { title = 'untitled' } = event.getBody<{ title?: string }>({})
    return { created: title, by: user.sub } // write to your own store here
  }
}
