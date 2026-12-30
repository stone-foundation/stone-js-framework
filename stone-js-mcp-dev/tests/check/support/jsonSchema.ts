/**
 * The part of JSON Schema that `check.schema.json` uses, as a few lines of code instead of a new
 * dependency: type, enum, const, pattern, minimum, minLength, required, properties,
 * additionalProperties, items, allOf, if/then and local `$ref`.
 *
 * It answers with the list of what is wrong, so that a failing test says where.
 */
type Schema = Record<string, any>

const typeOf = (value: unknown): string => {
  if (value === null) { return 'null' }
  if (Array.isArray(value)) { return 'array' }
  if (typeof value === 'number' && Number.isInteger(value)) { return 'integer' }
  return typeof value
}

const matches = (value: unknown, type: string): boolean => typeOf(value) === type || (type === 'number' && typeOf(value) === 'integer')

/**
 * Validate a value against a schema.
 *
 * @param value - The value.
 * @param schema - The schema.
 * @param root - The document the `$ref`s point into.
 * @param path - Where the value sits, for the messages.
 * @returns What is wrong; empty when the value is valid.
 */
export function validate (value: unknown, schema: Schema, root: Schema = schema, path: string = '$'): string[] {
  if (schema.$ref !== undefined) {
    const target = String(schema.$ref).replace(/^#\//, '').split('/').reduce<any>((node, key) => node?.[key], root)
    if (target === undefined) { return [`${path}: unresolved reference ${String(schema.$ref)}`] }
    return validate(value, target, root, path)
  }

  const errors: string[] = []

  if (schema.type !== undefined && ![schema.type].flat().some((type: string) => matches(value, type))) {
    return [`${path}: expected ${[schema.type].flat().join(' or ')}, got ${typeOf(value)}`]
  }
  if ('const' in schema && value !== schema.const) { errors.push(`${path}: expected ${JSON.stringify(schema.const)}`) }
  if (schema.enum !== undefined && !schema.enum.includes(value)) { errors.push(`${path}: ${JSON.stringify(value)} is not one of ${JSON.stringify(schema.enum)}`) }
  if (typeof value === 'string') {
    if (schema.pattern !== undefined && !new RegExp(schema.pattern).test(value)) { errors.push(`${path}: ${JSON.stringify(value)} does not match ${String(schema.pattern)}`) }
    if (schema.minLength !== undefined && value.length < schema.minLength) { errors.push(`${path}: shorter than ${String(schema.minLength)}`) }
  }
  if (typeof value === 'number' && schema.minimum !== undefined && value < schema.minimum) { errors.push(`${path}: below ${String(schema.minimum)}`) }

  if (Array.isArray(value) && schema.items !== undefined) {
    value.forEach((item, index) => errors.push(...validate(item, schema.items, root, `${path}[${String(index)}]`)))
  }

  if (typeOf(value) === 'object') {
    const record = value as Record<string, unknown>

    for (const key of schema.required ?? []) {
      if (!(key in record)) { errors.push(`${path}: missing ${String(key)}`) }
    }
    for (const [key, child] of Object.entries(schema.properties ?? {})) {
      if (key in record) { errors.push(...validate(record[key], child as Schema, root, `${path}.${key}`)) }
    }
    if (schema.additionalProperties === false) {
      for (const key of Object.keys(record)) {
        if (!(key in (schema.properties ?? {}))) { errors.push(`${path}: unexpected ${key}`) }
      }
    }
  }

  for (const part of schema.allOf ?? []) { errors.push(...validate(value, part, root, path)) }
  if (schema.if !== undefined && validate(value, schema.if, root, path).length === 0 && schema.then !== undefined) {
    errors.push(...validate(value, schema.then, root, path))
  }

  return errors
}
