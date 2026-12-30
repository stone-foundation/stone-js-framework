import { Service } from '@stone-js/core'

/**
 * The tax of an amount. Registered as `taxService`, so whatever needs it asks the container for it.
 */
@Service({ alias: 'taxService' })
export class TaxService {
  /** The tax is 20 percent. */
  withTax (amount: number): number {
    return amount * 120 / 100
  }
}
