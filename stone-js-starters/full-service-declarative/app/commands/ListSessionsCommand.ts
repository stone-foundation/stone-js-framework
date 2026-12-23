import { UserService } from '../services/UserService'
import { Session } from '../models/Session'
import { SessionService } from '../services/SessionService'
import { ILogger, IncomingEvent, isEmpty } from '@stone-js/core'
import { Command, CommandBuilder, ICommandHandler } from '@stone-js/node-cli-adapter'
import { DEFAULT_LIMIT, parseLimit } from '../helpers/query'

/**
 * ListSessionsCommandOptions
*/
export interface ListSessionsCommandOptions {
  logger: ILogger
  userService: UserService
  sessionService: SessionService
}

/**
 * List sessions command
 */
@Command({
  alias: 'ls',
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
export class ListSessionsCommand implements ICommandHandler<IncomingEvent> {
  private readonly logger: ILogger
  private readonly userService: UserService
  private readonly sessionService: SessionService

  /**
   * Create a new instance of ListSessionsCommand
   *
   * @param logger
   * @param sessionService
   */
  constructor ({ logger, sessionService, userService }: ListSessionsCommandOptions) {
    this.logger = logger
    this.userService = userService
    this.sessionService = sessionService
  }

  /**
   * Handler for the ListSessionsCommand
   *
   * @param event - Incoming event
   */
  async handle (event: IncomingEvent): Promise<void> {
    const email = event.get<string>('email')
    // What the operator typed after the command name: a number from yargs, never a field of a request.
    const limit = parseLimit(event.get('limit'))
    const sessions = isEmpty(email) ? await this.sessionService.list(limit) : await this.byEmail(email, limit)
    this.logger.info('List sessions command')
    console.table(sessions)
  }

  /**
   * The sessions of the user that an email names: nothing at all when no user has that email, and
   * not every session, which is what an unfiltered list would be.
   *
   * @param email - The email to filter by
   * @param limit - The number of sessions to list
   */
  private async byEmail (email: string, limit: number): Promise<Session[]> {
    const user = await this.userService.findByEmail({ email })

    return isEmpty(user) ? [] : await this.sessionService.getByUser(user, limit)
  }
}
