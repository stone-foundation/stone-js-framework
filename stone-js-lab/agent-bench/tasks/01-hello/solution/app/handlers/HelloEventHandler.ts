import { EventHandler, Get } from '@stone-js/router'

@EventHandler()
export class HelloEventHandler {
  @Get('/hello')
  hello (): { message: string } {
    return { message: 'Hello from Stone.js' }
  }
}
