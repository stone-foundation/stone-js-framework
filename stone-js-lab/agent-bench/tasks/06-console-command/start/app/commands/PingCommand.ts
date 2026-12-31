import { IncomingEvent } from '@stone-js/core'
import { Command, ICommandHandler } from '@stone-js/node-cli-adapter'

@Command({ name: 'ping', desc: 'Check that the application answers' })
export class PingCommand implements ICommandHandler<IncomingEvent> {
  handle (): void {
    console.log('pong')
  }
}
