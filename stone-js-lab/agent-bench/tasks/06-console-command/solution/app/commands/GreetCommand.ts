import { IncomingEvent } from '@stone-js/core'
import { Command, CommandBuilder, ICommandHandler } from '@stone-js/node-cli-adapter'

@Command({
  name: 'greet',
  desc: 'Greet someone',
  options: (yargs: CommandBuilder) => {
    return yargs
      .option('name', { type: 'string', default: 'World', desc: 'Who to greet' })
      .option('shout', { type: 'boolean', default: false, desc: 'Say it in upper case' })
  }
})
export class GreetCommand implements ICommandHandler<IncomingEvent> {
  handle (event: IncomingEvent): void {
    const line = `Hello ${event.get<string>('name', 'World')}!`

    console.log(event.get<boolean>('shout', false) ? line.toUpperCase() : line)
  }
}
