/**
 * An order that does not exist. Domain code: it knows nothing about how a caller is answered.
 */
export class OrderNotFoundError extends Error {
  readonly orderId: string

  constructor (orderId: string) {
    super(`Order ${orderId} does not exist.`)
    this.name = 'OrderNotFoundError'
    this.orderId = orderId
  }
}
