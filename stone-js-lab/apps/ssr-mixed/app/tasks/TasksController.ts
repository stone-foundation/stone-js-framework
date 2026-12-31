import { EventHandler, Get, Post } from '@stone-js/router'

/**
 * Tasks: routes of the same application that renders the pages.
 *
 * Nothing here knows about React. The kernel answers `/tasks` the way it answers `/`: the server
 * that renders the page is the server that serves the route.
 */
@EventHandler('/tasks', { name: 'tasks' })
export class TasksController {
  /**
   * @returns The tasks.
   */
  @Get('/', { name: 'list' })
  list (): { tasks: Array<{ id: number, title: string }> } {
    return { tasks: [{ id: 1, title: 'Read the lab' }] }
  }

  /**
   * @returns What was created.
   */
  @Post('/', { name: 'create' })
  create (): { created: true } {
    return { created: true }
  }
}
