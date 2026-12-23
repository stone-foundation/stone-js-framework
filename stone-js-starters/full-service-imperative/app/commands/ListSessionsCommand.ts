import { ILogger, IncomingEvent, isEmpty } from '@stone-js/core'
import { IUserService } from '../services/contracts/IUserService'
import { ISessionService } from '../services/contracts/ISessionService'
import { CommandBuilder, defineCommand, FunctionalCommandHandler } from '@stone-js/node-cli-adapter'
import { DEFAULT_LIMIT, parseLimit } from '../helpers/query'

/**
 * ListSessionsCommandOptions
*/
export interface ListSessionsCommandOptions {
  logger: ILogger
  userService: IUserService
  sessionService: ISessionService
}

/**
 * Factory List sessions command
 */
export function factoryListSessionsCommand ({ logger, sessionService, userService }: ListSessionsCommandOptions): FunctionalCommandHandler<IncomingEvent> {
  return async function (event: IncomingEvent): Promise<void> {
    const email = event.get<string>('email')
    // What the operator typed after the command name: a number from yargs, never a field of a request.
    const limit = parseLimit(event.get('limit'))
    const user = isEmpty(email) ? undefined : await userService.findByEmail({ email })
    const sessions = isEmpty(user)
      ? await sessionService.list(limit)
      : await sessionService.getByUser(user, limit)
    logger.info('List sessions command')
    console.table(sessions)
  }
}

/**
 * List sessions command
 */
export const ListSessionsCommand = defineCommand(factoryListSessionsCommand, {
  alias: 'ls',
  isFactory: true,
  name: 'list-sessions',
  desc: 'List sessions',
  options: (yargs: CommandBuilder) => {
    return yargs
      .option('email', {
        alias: 'e',
        type: 'string',
        default: undefined,
        desc: 'Filter sessions by email'
      })
      .option('limit', {
        alias: 'l',
        type: 'number',
        default: DEFAULT_LIMIT,
        desc: 'Number of sessions to list'
      })
  }
})
