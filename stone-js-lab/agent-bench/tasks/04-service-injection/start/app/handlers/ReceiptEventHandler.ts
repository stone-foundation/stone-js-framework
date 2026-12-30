import { IncomingHttpEvent } from '@stone-js/http-core'
import { EventHandler, Get } from '@stone-js/router'

export interface Receipt {
  amount: number
  total: number
}

@EventHandler('/receipts')
export class ReceiptEventHandler {
  @Get('/:amount')
  show (event: IncomingHttpEvent): Receipt {
    const amount = Number(event.get('amount'))

    // The tax is 20 percent.
    return { amount, total: amount * 120 / 100 }
  }
}
