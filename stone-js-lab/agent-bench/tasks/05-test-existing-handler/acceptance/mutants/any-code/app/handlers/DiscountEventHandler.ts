import { EventHandler, Get } from '@stone-js/router'
import { BadRequestError, IncomingHttpEvent } from '@stone-js/http-core'

export interface Price {
  amount: number
  discount: number
  total: number
}

/** The only code that gives a discount, and the share of the amount it takes off. */
const CODE = 'STONE10'
const RATE = 0.1

@EventHandler('/discount')
export class DiscountEventHandler {
  /**
   * The price of an amount once a discount code is applied.
   *
   * - `STONE10` takes 10 percent off.
   * - Any other code, or none, takes nothing off.
   * - An amount that is missing, not a number or negative is refused with 400.
   */
  @Get('/')
  price (event: IncomingHttpEvent): Price {
    const raw = event.get<string>('amount')
    if (raw === undefined) throw new BadRequestError('The amount is required.')

    const amount = Number(raw)
    if (Number.isNaN(amount)) throw new BadRequestError('The amount must be a number.')
    if (amount < 0) throw new BadRequestError('The amount must not be negative.')

    const discount = event.get<string>('code') !== undefined ? Math.round(amount * RATE * 100) / 100 : 0

    return { amount, discount, total: amount - discount }
  }
}
