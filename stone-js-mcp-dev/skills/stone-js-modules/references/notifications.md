# Notifications (`@stone-js/notifications`)

Tell a person something, on the channels they use, in THEIR language. The service is `notifier`;
a `@Notice` class says what a message contains per channel and, with `on`, which domain event triggers it.
Delivery is "decide now, deliver later": with `@stone-js/queue` enabled it is queued, without it it is inline.

## Activate

Decorator form (`@StoneApp` on the last line of the stack). A `@Notice` class activates the module by itself
(it carries the blueprint); `@Notifications` sets the module options:

```ts
import { StoneApp } from '@stone-js/core'
import { Routing } from '@stone-js/router'
import { Notifications } from '@stone-js/notifications'

@Notifications({ default: ['smtp'], channels: [{ name: 'smtp', driver: 'smtp', from: 'App <no-reply@example.test>' }] })
@Routing()
@StoneApp({ name: 'accounts' })
export class Application {}
```

Blueprint form, same module, same `stone.notifications` keys (JavaScript). `defineNotice` is the imperative `@Notice`:

```js
import { defineConfig, defineStoneApp } from '@stone-js/core'
import { routerBlueprint } from '@stone-js/router'
import { notificationsBlueprint, defineNotice } from '@stone-js/notifications'

class Receipt {
  notify ({ amount }) { return `Amount: ${amount}` }
}

export const BlueprintApplication = defineStoneApp({ name: 'accounts' }, [routerBlueprint, notificationsBlueprint])

export const NotificationsConfig = defineConfig((blueprint) => {
  blueprint.set('stone.notifications.default', ['log'])
  blueprint.add('stone.notifications.notices', [defineNotice(Receipt, { name: 'receipt' })])
})
```

## Example

The `recorder` channel is a plain object with `name` and `send`: the in-process stand-in for a mail provider.

```ts
import { StoneApp } from '@stone-js/core'
import type { IncomingHttpEvent } from '@stone-js/http-core'
import { EventHandler, Post, Routing } from '@stone-js/router'
import { Notice, Notifications } from '@stone-js/notifications'

export const sent: string[] = []

const recorder = {
  name: 'recorder',
  send: async (message: { subject: string, body: string }, recipient: { email?: string }) => {
    sent.push(`${recipient.email} | ${message.subject} | ${message.body}`)
    return { status: 'sent' as const }
  }
}

@Notifications({
  default: ['recorder'],
  channels: [{ name: 'recorder', factory: () => recorder }],
  // An id becomes a person here. The locale is the RECIPIENT's: it picks the language of the message.
  recipients: async (id: string) => ({ id, email: `${id}@example.test`, locale: id === 'ada' ? 'fr' : 'en' }),
  templates: { welcome: { subject: 'Welcome {{name}}', body: 'Hello {{name}}, your account is ready.' } }
})
@Routing()
@StoneApp({ name: 'accounts' })
export class Application {}

// The name is the template key: `notifier.notify(to, 'receipt', params)` asks this class what to say.
@Notice({ name: 'receipt', channels: ['recorder'] })
export class Receipt {
  notify (params: { amount: number }, { locale }: { locale: string }) {
    return { recorder: locale === 'fr' ? { subject: 'Reçu', body: `Montant : ${params.amount}` } : { subject: 'Receipt', body: `Amount: ${params.amount}` } }
  }
}

@EventHandler('/accounts')
export class AccountController {
  private readonly notifier: any

  constructor ({ notifier }: { notifier: any }) { this.notifier = notifier }

  // @ts-expect-error TS1241: a method decorator is typed with the legacy signature on purpose (#266)
  @Post('/')
  async create (event: IncomingHttpEvent) {
    const { id, name } = event.getBody<{ id: string, name: string }>({ id: '', name: '' })
    const welcome = await this.notifier.notify(id, 'welcome', { name })
    const receipt = await this.notifier.notify([id, 'bob'], 'receipt', { amount: 30 })
    return { welcome: welcome.deliveries.map((d: any) => d.status), receipts: receipt.deliveries.length }
  }
}
```

- `notify(to, template, params, options)`: `to` is a recipient object, an id, or an array of either. It NEVER throws: the answer is `{ queued, deliveries, duplicate? }` and a failure is an outcome (`failed`, `unreachable`) plus a log line.
- Content comes from, in order: the `@Notice` of that name (per channel, per recipient locale), `templates`, the `@stone-js/i18n` catalogue (`<key>.subject`, `<key>.body`), the key itself.
- `notifier.preview(to, template, params)` renders what delivery would send, without sending.

## React to an event

A notice with `on` is subscribed to a domain event by the key router: nobody calls the notifier. The notice MUST answer `recipients(event)`.
The app is event-driven: `@KeyRouting()` takes the place of `@Routing()` (the two are mutually exclusive), here on Lambda:

```ts
import { StoneApp } from '@stone-js/core'
import { AwsLambda } from '@stone-js/aws-lambda-adapter'
import { KeyRouting } from '@stone-js/router'
import { Notice, Notifications } from '@stone-js/notifications'

export const delivered: string[] = []

const channel = { name: 'recorder', send: async (message: { body: string }) => { delivered.push(message.body); return { status: 'sent' as const } } }

@Notifications({
  default: ['recorder'],
  channels: [{ name: 'recorder', factory: () => channel }],
  recipients: async (id: string) => ({ id, email: `${id}@example.test` })
})
@KeyRouting()
@AwsLambda()
@StoneApp({ name: 'billing' })
export class Application {}

@Notice({ name: 'invoice.paid.notice', on: 'invoice.paid', channels: ['recorder'] })
export class InvoicePaid {
  recipients (event: { customerId: string }) { return event.customerId }
  notify (event: { number: string }) { return `Invoice ${event.number} is paid.` }
}
```

## Keys

| Key (`stone.notifications.*`) | Meaning |
|---|---|
| `default` | Channels used when a call or a notice names none. Defaults to `['log']`. |
| `channels[]` | `{ name, driver }` or `{ name, factory }` (a function returning `{ name, send }`). Class form: `@NotificationChannel('sms')` on a class with `send`. |
| `recipients(id)` | Turns an id into `{ id, email, phone, deviceTokens, locale }`. |
| `templates` | `{ key: string \| { subject, body } \| (params, locale) => ({ subject, body }) }`, placeholders `{{name}}`. |
| `dispatch` | `'queue'` or `'inline'`. Unset: queued when `@stone-js/queue` is enabled, else inline. Per call: `inline: true`, `delay`, `channels`, `locale`, `dedupe`. |
| `queue`, `attempts` | Which queue and how many attempts a queued delivery gets. |
| `dedupe: { ttl, store }` | Window of `notify(..., { dedupe: 'key' })` (needs `@stone-js/cache`). |
| `announce` | `false` stops `notification.delivered` / `notification.failed` events on the event bus. |

| Channel driver | Reaches | Needs |
|---|---|---|
| `log` | nobody: writes an `info` line | nothing (the default) |
| `in-app` | the tab already open | `@stone-js/realtime` |
| `smtp` | a mailbox | `nodemailer`, `from`, a `transport` or `url` |
| `{ name, factory }` | anything (SMS, push, chat) | your client |

## Pitfalls

- **Symptom:** `notify` answers `{ status: 'sent', channel: 'log' }` and nobody receives anything.
  **Cause:** `log` is the default channel, it counts as `sent` and only writes an `info` line. A `warn` ("notifications are going to the log, which reaches nobody") says so once, hidden by the default log level `error`.
  **Fix:** configure a real channel AND name it in `default`.
- **Symptom:** `notify('ada', ...)` answers `deliveries: []`, nothing else.
  **Cause:** an id needs `stone.notifications.recipients`; without it the recipient is dropped with a `warn` ("a notification named a recipient by id, and nothing can turn an id into a person").
  **Fix:** set `recipients`, or pass the recipient object itself.
- **Symptom:** the subject and the body are the template key (`invoice.late`).
  **Cause:** no notice, template or catalogue entry matches the key. The key is rendered on purpose, never an empty string.
  **Fix:** declare the notice or template, or add `<key>.subject` and `<key>.body` to the catalogue.
- **Symptom:** a channel name nobody registered answers `{ status: 'failed', retryable: false }` instead of throwing.
  **Cause:** `notify` never throws; the reason reads "No notification channel is registered as 'sms'." (a setup mistake is permanent, any other channel throw is retryable).
  **Fix:** read `deliveries[].reason`, register the channel under `stone.notifications.channels`.
- **Symptom:** a `@Notice` with `on` delivers nothing and the log says "the notice 'x' reacts to an event and does not answer `recipients(event)`, so nobody can be told."
  **Cause:** only the notice knows which field of the event holds the person.
  **Fix:** add `recipients(event)`, or drop `on` and call the notifier.
- **Symptom:** with `@stone-js/queue` enabled `notify` answers `{ queued: true, deliveries: [] }` and the channel has not been called.
  **Cause:** delivery is queued; a worker sends it later.
  **Fix:** pass `inline: true` to wait for the outcome, or run the worker (`worker.drain()` in tests).
- **Symptom:** `dedupe` is passed and the message is sent twice, with a `warn` "a notification asked to be sent once and no cache is enabled".
  **Cause:** deduplication is a `cache.add` on the key.
  **Fix:** enable `@stone-js/cache` (a memory store is per process).
- **Symptom:** a `@Notice` whose `notify` throws still delivers a message, and its text is the template key.
  **Cause:** a throwing notice falls back to the template path and is logged ("the notice 'x' threw").
  **Fix:** read the error log; fix `notify`.
