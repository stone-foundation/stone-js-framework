This is a Stone.js service. `GET /receipts/:amount` answers `{ amount, total }`, and the handler computes the tax itself.
Move the tax computation into a service registered in the container under the alias `taxService`, with a method `withTax(amount: number): number`. Keep the rate at 20 percent.
The handler must receive that service by dependency injection and use it to compute the total.
The answers of the route do not change.
Make sure `npm test` passes when you are done.
