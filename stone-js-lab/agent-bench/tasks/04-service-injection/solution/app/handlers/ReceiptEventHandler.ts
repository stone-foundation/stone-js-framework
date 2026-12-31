import { IncomingHttpEvent } from '@stone-js/http-core'
import { EventHandler, Get } from '@stone-js/router'
import { TaxService } from '../services/TaxService'

export interface Receipt {
  amount: number
  total: number
}

export interface ReceiptEventHandlerOptions {
  taxService: TaxService
}

@EventHandler('/receipts')
export class ReceiptEventHandler {
  private readonly taxService: TaxService

  constructor ({ taxService }: ReceiptEventHandlerOptions) {
    this.taxService = taxService
  }

  @Get('/:amount')
  show (event: IncomingHttpEvent): Receipt {
    const amount = Number(event.get('amount'))

    return { amount, total: this.taxService.withTax(amount) }
  }
}
