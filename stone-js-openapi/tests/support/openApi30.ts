/**
 * A hand-written reader for what an OpenAPI 3.0.3 document must satisfy to be self-consistent.
 *
 * No validator package is available to this module without adding a dependency, and a dependency to
 * test a document builder is the wrong trade. So the rules that matter for a *derived* document are
 * written out here, each one a defect this package has actually shipped or could ship:
 *
 * - every `$ref` resolves inside the document,
 * - every security scheme an operation requires is defined,
 * - `operationId`s are unique,
 * - every `{param}` in a path is declared, and every path parameter is in the path,
 * - every schema uses only the keywords a 3.0.3 Schema Object has (no 3.1 `examples`, `const` or
 *   type arrays, no `$schema`, nothing a validation library left behind).
 *
 * It returns the problems rather than throwing, so a test can name the one it expects, and a test of
 * the reader itself can prove it rejects the documents this package used to produce.
 */

type Json = Record<string, any>

const METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace']
const TYPES = ['array', 'boolean', 'integer', 'number', 'object', 'string']
const SECURITY_TYPES = ['apiKey', 'http', 'oauth2', 'openIdConnect']
const SCHEMA_KEYWORDS = new Set([
  'title', 'multipleOf', 'maximum', 'exclusiveMaximum', 'minimum', 'exclusiveMinimum', 'maxLength', 'minLength',
  'pattern', 'maxItems', 'minItems', 'uniqueItems', 'maxProperties', 'minProperties', 'required', 'enum', 'type',
  'allOf', 'oneOf', 'anyOf', 'not', 'items', 'properties', 'additionalProperties', 'description', 'format',
  'default', 'nullable', 'discriminator', 'readOnly', 'writeOnly', 'xml', 'externalDocs', 'example', 'deprecated',
  '$ref'
])

const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null && !Array.isArray(value)

/** Follow a local `#/a/b` reference, or `undefined` when it leads nowhere. */
const resolve = (document: Json, ref: string): unknown => {
  if (!ref.startsWith('#/')) { return undefined }
  return ref.slice(2).split('/')
    .map((part) => part.replace(/~1/g, '/').replace(/~0/g, '~'))
    .reduce<any>((node, part) => (isObject(node) || Array.isArray(node) ? (node as Record<string, unknown>)[part] : undefined), document)
}

/** Check one Schema Object, and every schema inside it. */
const checkSchema = (document: Json, schema: unknown, at: string, problems: string[]): void => {
  if (!isObject(schema)) { problems.push(`${at}: a schema must be an object`); return }

  for (const [keyword, value] of Object.entries(schema)) {
    if (!SCHEMA_KEYWORDS.has(keyword) && !keyword.startsWith('x-')) {
      problems.push(`${at}: \`${keyword}\` is not a keyword of an OpenAPI 3.0 schema`)
    }
    if (keyword === 'type' && !TYPES.includes(value as string)) {
      problems.push(`${at}/type: ${JSON.stringify(value)} is not one of ${TYPES.join(', ')}`)
    }
    if (['nullable', 'exclusiveMinimum', 'exclusiveMaximum'].includes(keyword) && typeof value !== 'boolean') {
      problems.push(`${at}/${keyword}: must be a boolean in 3.0, found ${JSON.stringify(value)}`)
    }
    if (keyword === '$ref' && resolve(document, String(value)) === undefined) {
      problems.push(`${at}/$ref: ${String(value)} does not resolve`)
    }
  }

  if (schema.required !== undefined && !(Array.isArray(schema.required) && schema.required.every((r: unknown) => typeof r === 'string'))) {
    problems.push(`${at}/required: must be a list of names`)
  }
  if (schema.items !== undefined) { checkSchema(document, schema.items, `${at}/items`, problems) }
  if (isObject(schema.additionalProperties)) { checkSchema(document, schema.additionalProperties, `${at}/additionalProperties`, problems) }
  if (schema.not !== undefined) { checkSchema(document, schema.not, `${at}/not`, problems) }
  for (const [name, property] of Object.entries(schema.properties ?? {})) {
    checkSchema(document, property, `${at}/properties/${name}`, problems)
  }
  for (const combinator of ['allOf', 'anyOf', 'oneOf']) {
    ;(schema[combinator] ?? []).forEach((member: unknown, index: number) => {
      checkSchema(document, member, `${at}/${combinator}/${index}`, problems)
    })
  }
}

const checkContent = (document: Json, content: unknown, at: string, problems: string[]): void => {
  if (content === undefined) { return }
  for (const [media, entry] of Object.entries(content as Json)) {
    if (entry.schema !== undefined) { checkSchema(document, entry.schema, `${at}/content/${media}/schema`, problems) }
  }
}

/**
 * Every way the document is not a self-consistent OpenAPI 3.0.3 document.
 *
 * @param document - The document, as parsed JSON.
 * @returns The problems found, empty when there are none.
 */
export function openApi30Problems (document: Json): string[] {
  const problems: string[] = []
  const operationIds = new Map<string, string>()

  if (!/^3\.0\.\d+$/.test(String(document.openapi))) { problems.push(`openapi: ${String(document.openapi)} is not 3.0.x`) }
  if (typeof document.info?.title !== 'string' || typeof document.info?.version !== 'string') {
    problems.push('info: title and version are required')
  }
  for (const server of document.servers ?? []) {
    if (typeof server.url !== 'string') { problems.push('servers: every server needs a url') }
  }

  const schemes = document.components?.securitySchemes ?? {}
  for (const [name, scheme] of Object.entries<Json>(schemes)) {
    if (!SECURITY_TYPES.includes(scheme.type)) { problems.push(`components/securitySchemes/${name}: unknown type`) }
    if (scheme.type === 'http' && typeof scheme.scheme !== 'string') { problems.push(`components/securitySchemes/${name}: an http scheme needs \`scheme\``) }
  }
  for (const [name, schema] of Object.entries(document.components?.schemas ?? {})) {
    checkSchema(document, schema, `components/schemas/${name}`, problems)
  }

  for (const [path, item] of Object.entries<Json>(document.paths ?? {})) {
    if (!path.startsWith('/')) { problems.push(`${path}: a path starts with /`) }
    const templated = [...path.matchAll(/\{(\w+)\}/g)].map((match) => match[1])

    for (const [method, operation] of Object.entries<Json>(item)) {
      if (!METHODS.includes(method)) { continue }
      const at = `paths/${path}/${method}`

      if (operation.operationId !== undefined) {
        const previous = operationIds.get(operation.operationId)
        if (previous !== undefined) { problems.push(`${at}: operationId "${String(operation.operationId)}" is already used by ${previous}`) }
        operationIds.set(operation.operationId, at)
      }

      const parameters: Json[] = [...(item.parameters ?? []), ...(operation.parameters ?? [])]
      const declared = parameters.filter((parameter) => parameter.in === 'path').map((parameter) => parameter.name)
      for (const name of templated) {
        if (!declared.includes(name)) { problems.push(`${at}: {${name}} is in the path but not declared`) }
      }
      for (const parameter of parameters) {
        if (parameter.in === 'path' && !templated.includes(parameter.name)) { problems.push(`${at}: path parameter ${String(parameter.name)} is not in the path`) }
        if (parameter.in === 'path' && parameter.required !== true) { problems.push(`${at}: path parameter ${String(parameter.name)} must be required`) }
        if (parameter.schema !== undefined) { checkSchema(document, parameter.schema, `${at}/parameters/${String(parameter.name)}`, problems) }
      }

      checkContent(document, operation.requestBody?.content, `${at}/requestBody`, problems)
      if (!isObject(operation.responses) || Object.keys(operation.responses).length === 0) {
        problems.push(`${at}: an operation needs at least one response`)
      }
      for (const [status, response] of Object.entries<Json>(operation.responses ?? {})) {
        if (typeof response.description !== 'string') { problems.push(`${at}/responses/${status}: a description is required`) }
        checkContent(document, response.content, `${at}/responses/${status}`, problems)
      }

      for (const requirement of operation.security ?? []) {
        for (const name of Object.keys(requirement)) {
          if (schemes[name] === undefined) { problems.push(`${at}: security scheme "${name}" is required but not defined`) }
        }
      }
    }
  }

  return problems
}
