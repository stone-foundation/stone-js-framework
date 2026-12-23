/**
 * Tells whether a value is a non-empty string.
 *
 * A request field arrives as whatever the caller sent: a number, a list, an object, nothing. A route
 * that writes it asks this first, and answers 400 when it is not what the column holds.
 *
 * @param value - The value of a request field
 * @returns `true` for a non-empty string
 */
export const isFilled = (value: unknown): value is string => typeof value === 'string' && value !== ''
