---
"@stone-js/auth": patch
"@stone-js/authz": patch
"@stone-js/cache": patch
"@stone-js/cloud-file": patch
"@stone-js/config-source": patch
"@stone-js/event-bus": patch
"@stone-js/i18n": patch
"@stone-js/queue": patch
"@stone-js/rate-limit": patch
"@stone-js/realtime": patch
"@stone-js/resources": patch
"@stone-js/telemetry": patch
"@stone-js/validation": patch
---

refactor(errors): every error a module raises carries a stable `code`, and the modules share one base

Of the nineteen errors the modules raise, only four carried a `code`; the other fifteen left `error.code` undefined, so a script or a log query had to parse the message. Each now sets one, as a string that does not change when the message is reworded:

`AuthenticationError` `AUTHENTICATION_FAILED`, `InsufficientScopeError` `INSUFFICIENT_SCOPE`, `AuthConfigurationError` `AUTH_CONFIGURATION_ERROR`, `AuthorizationError` `AUTHORIZATION_DENIED`, `ValidationError` `VALIDATION_FAILED`, `ResourceContractError` `RESOURCE_CONTRACT_VIOLATION`, `CacheError` `CACHE_ERROR`, `QueueError` `QUEUE_ERROR`, `RealtimeError` `REALTIME_ERROR`, `EventBusError` `EVENT_BUS_ERROR`, `I18nError` `I18N_ERROR`, `CloudFileError` `CLOUD_FILE_ERROR`, `ConfigSourceError` `CONFIG_SOURCE_ERROR`, `RateLimitConfigurationError` `RATE_LIMIT_CONFIGURATION_ERROR`, `TelemetryError` `TELEMETRY_ERROR`.

`RateLimitError` (`RATE_LIMIT_EXCEEDED`), `McpError`, `McpConfigurationError` and `NotificationConfigurationError` already had one and keep it. A `code` passed by the caller in the options still wins.

`ResourceContractError` and `TelemetryError` extended `RuntimeError` while every other module error extends `IntegrationError` (itself a `RuntimeError`). They now extend `IntegrationError` too, so `instanceof IntegrationError` catches all of them.

The configuration error of `@stone-js/auth` was the only one not spelled `*ConfigurationError`.

### Breaking

- Before: `AuthConfigError` from `@stone-js/auth`, whose `name` was `'AuthConfigError'`. After: `AuthConfigurationError`, whose `name` is `'AuthConfigurationError'`. An error handler registered under the old name must use the new one.
- Before: `error.code` was `undefined` on fifteen module errors. After: each has a stable `code`: `AuthenticationError` `AUTHENTICATION_FAILED`, `InsufficientScopeError` `INSUFFICIENT_SCOPE`, `AuthConfigurationError` `AUTH_CONFIGURATION_ERROR`, `AuthorizationError` `AUTHORIZATION_DENIED`, `ValidationError` `VALIDATION_FAILED`, `ResourceContractError` `RESOURCE_CONTRACT_VIOLATION`, `CacheError` `CACHE_ERROR`, `QueueError` `QUEUE_ERROR`, `RealtimeError` `REALTIME_ERROR`, `EventBusError` `EVENT_BUS_ERROR`, `I18nError` `I18N_ERROR`, `CloudFileError` `CLOUD_FILE_ERROR`, `ConfigSourceError` `CONFIG_SOURCE_ERROR`, `RateLimitConfigurationError` `RATE_LIMIT_CONFIGURATION_ERROR`, `TelemetryError` `TELEMETRY_ERROR`. Code that tested `error.code === undefined` to recognise them must test `error.name` or the new code.
