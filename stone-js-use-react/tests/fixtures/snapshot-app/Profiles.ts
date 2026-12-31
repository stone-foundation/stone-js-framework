import { Service } from '@stone-js/core'
import { Snapshot } from '../../../src/decorators/Snapshot'

/** A service that loads one profile. */
@Service({ alias: 'profiles' })
export class Profiles {
  @Snapshot()
  async show (user: string): Promise<{ user: string }> {
    await new Promise((resolve) => setTimeout(resolve, 1))
    return { user }
  }
}
