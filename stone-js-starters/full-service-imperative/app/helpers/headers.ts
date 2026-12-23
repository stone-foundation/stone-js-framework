/**
 * The names of the headers a message carries, and never their values.
 *
 * `Authorization` and `Cookie` carry credentials, and a log is read by far more people than a request.
 * An HTTP request keeps its headers in a plain object and an HTTP response in a `Headers`. A message of
 * another context has none: a command run from the console, a job taken from a queue. It answers an
 * empty list, so a hook written for the HTTP context does not break the others.
 *
 * @param message - An incoming event or an outgoing response, of any context
 * @returns The header names, in the order the message holds them
 */
export function headerNames (message: unknown): string[] {
  const headers = (message as { headers?: unknown } | undefined)?.headers

  if (headers instanceof Headers) { return [...headers.keys()] }
  if (typeof headers === 'object' && headers !== null) { return Object.keys(headers) }

  return []
}
