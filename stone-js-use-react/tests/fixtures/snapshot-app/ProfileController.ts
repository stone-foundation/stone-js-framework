import { EventHandler, Get } from '@stone-js/router'
import { IncomingHttpEvent } from '@stone-js/http-core'

/** Loads a profile through the service, then answers with what this event's snapshot holds. */
@EventHandler('/profile')
export class ProfileController {
  private readonly profiles: { show: (user: string) => Promise<{ user: string }> }
  private readonly snapshot: { toJson: () => string }

  constructor ({ profiles, snapshot }: any) {
    this.profiles = profiles
    this.snapshot = snapshot
  }

  @Get('/:user')
  async show (event: IncomingHttpEvent): Promise<unknown> {
    const user = String(event.getParam('user'))
    // The slow one is still on its way to the service when the fast one has booted and finished.
    await new Promise((resolve) => setTimeout(resolve, user === 'slow' ? 40 : 0))
    const profile = await this.profiles.show(user)
    return { profile, snapshot: JSON.parse(this.snapshot.toJson()) }
  }
}
