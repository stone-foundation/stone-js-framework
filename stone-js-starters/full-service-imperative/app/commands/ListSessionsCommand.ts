import { ILogger, IncomingEvent, isEmpty } from '@stone-js/core'
import { Session } from '../models/Session'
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
  /**
   * The sessions of the user that an email names: nothing at all when no user has that email, and
   * not every session, which is what an unfiltered list would be.
   */
  const byEmail = async (email: string, limit: number): Promise<Session[]> => {
    const user = await userService.findByEmail({ email })

    return isEmpty(user) ? [] : await sessionService.getByUser(user, limit)
  }

  return async function (event: IncomingEvent): Promise<void> {
    const email = event.get<string>('email')
    // What the operator typed after the command name: a number from yargs, never a field of a request.
    const limit = parseLimit(event.get('limit'))
    const sessions = isEmpty(email) ? await sessionService.list(limit) : await byEmail(email, limit)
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
