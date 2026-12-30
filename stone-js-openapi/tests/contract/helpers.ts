import { compareContracts } from '../../src/contract/compareContracts'
import { CompareContractsOptions, ContractComparison, FindingKind } from '../../src/contract/types'

/** A document, as parsed from JSON. */
export type Doc = Record<string, any>

/** Where the request body schema of `POST /x` is, and where the 200 response schema of `GET /x` is. */
export const BODY = '/requestBody/content/application~1json/schema'
export const ANSWER = '/responses/200/content/application~1json/schema'

/** What a test expects of one finding: its kind, its code, and where (relative to the schema). */
export type Expected = ReadonlyArray<readonly [FindingKind, string, string]>

export const doc = (paths: Doc, components?: Doc): Doc => ({
  openapi: '3.0.3',
  info: { title: 'Test', version: '1' },
  paths,
  ...(components === undefined ? {} : { components })
})

export const media = (schema?: unknown, type = 'application/json'): Doc => ({
  content: { [type]: schema === undefined ? {} : { schema } }
})

export const answers = (schema?: unknown, status = '200'): Doc => ({
  [status]: { description: 'answer', ...(schema === undefined ? {} : media(schema)) }
})

/** `GET /x` answering `200` with a body of this schema. */
export const getting = (schema?: unknown, components?: Doc): Doc => {
  return doc({ '/x': { get: { responses: answers(schema) } } }, components)
}

/** `POST /x` taking a body of this schema. */
export const posting = (schema?: unknown, components?: Doc): Doc => {
  return doc({ '/x': { post: { requestBody: { required: true, ...media(schema) }, responses: answers() } } }, components)
}

/** `GET /x` taking one parameter. */
export const taking = (parameters: Doc[], components?: Doc): Doc => {
  return doc({ '/x': { get: { parameters, responses: answers() } } }, components)
}

export const query = (name: string, schema?: unknown, required?: boolean): Doc => ({
  name,
  in: 'query',
  ...(required === undefined ? {} : { required }),
  ...(schema === undefined ? {} : { schema })
})

/** The findings of a comparison, as `[kind, code, operation, pointer]`. */
export const found = (result: ContractComparison): string[][] => {
  return result.findings.map((finding) => [finding.kind, finding.code, finding.operation, finding.pointer])
}

/** The findings of a comparison, as `[kind, code, pointer]`, for a test about one operation. */
export const here = (result: ContractComparison): string[][] => {
  return result.findings.map((finding) => [finding.kind, finding.code, finding.pointer])
}

export const compare = (contract: unknown, derived: unknown, options?: CompareContractsOptions): ContractComparison => {
  return compareContracts(contract, derived, options)
}

/** Deep-freeze a value, so a comparison that touches it throws. */
export const freeze = <T>(value: T): T => {
  if (typeof value === 'object' && value !== null) {
    Object.values(value).forEach(freeze)
    Object.freeze(value)
  }
  return value
}
