import { fromZod, isZodLike } from './adapters/zod'
import { ValidationError } from './errors/ValidationError'
import { fromStandard, isStandardSchema } from './adapters/standardSchema'
import { NativeSchema, SchemaInput } from './declarations'

/**
 * Normalises any supported schema input into a Stone.js {@link NativeSchema}.
 *
 * Resolution order: a Zod-like `safeParse` first, then a Standard Schema (`~standard`, which covers
 * Valibot and ArkType), then a native Stone.js schema (`validate`). The order matters for one
 * schema in particular: Zod 3.24+ and Zod 4 implement both, and only `safeParse` hands over the
 * `code` of the rule that failed, where the Standard Schema entry carries a path and a message and
 * nothing else.
 *
 * @param input - The schema to resolve.
 * @returns A Stone.js validation schema.
 * @throws {ValidationError} When the input is not a recognisable schema.
 */
export function resolveSchema<T> (input: SchemaInput<T>): NativeSchema<T> {
  if (isZodLike(input)) {
    return fromZod(input)
  }

  if (isStandardSchema(input)) {
    return fromStandard(input)
  }

  if (isNativeSchema<T>(input)) {
    return input
  }

  throw new ValidationError('Unrecognised validation schema: expected a Standard Schema, a Zod-like schema, or a Stone.js schema.', { issues: [] })
}

/**
 * Whether a value is already a native Stone.js {@link NativeSchema}.
 *
 * @param value - The value to test.
 * @returns True when it exposes a `validate` function.
 */
export function isNativeSchema<T> (value: unknown): value is NativeSchema<T> {
  return typeof (value as NativeSchema<T> | undefined)?.validate === 'function'
}
