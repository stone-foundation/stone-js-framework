/**
 * What a comparison can say about one place.
 *
 * - `missing`: the contract promises it, the code does not declare it. An error.
 * - `mismatch`: both declare it and they disagree in a way that breaks a promise. An error.
 * - `extra`: the code declares it, the contract does not. The caller decides (a warning by default).
 * - `unverified`: the engine cannot decide, and says so instead of guessing.
 */
export type FindingKind = 'missing' | 'mismatch' | 'extra' | 'unverified'

/** The schema keywords whose difference breaks a promise, each with its own stable code. */
export type DecidedKeyword =
  | 'type'
  | 'enum'
  | 'format'
  | 'minimum'
  | 'maximum'
  | 'minLength'
  | 'maxLength'
  | 'minItems'
  | 'maxItems'
  | 'additionalProperties'

/**
 * The stable, machine-readable name of a finding. A caller can match on it, and a code is never
 * renamed once released.
 */
export type FindingCode =
  | 'operation.missing'
  | 'operation.extra'
  | 'operation.operationId.mismatch'
  | 'parameter.missing'
  | 'parameter.extra'
  | 'parameter.required.mismatch'
  | 'requestBody.missing'
  | 'requestBody.extra'
  | 'requestBody.required.mismatch'
  | 'requestBody.mediaType.missing'
  | 'requestBody.mediaType.extra'
  | 'response.missing'
  | 'response.extra'
  | 'response.status.unverified'
  | 'response.default.unverified'
  | 'response.body.undescribed'
  | 'response.body.extra'
  | 'response.mediaType.missing'
  | 'response.mediaType.extra'
  | `schema.${DecidedKeyword}.mismatch`
  | 'schema.type.unverified'
  | 'schema.additionalProperties.unverified'
  | 'schema.property.missing'
  | 'schema.property.extra'
  | 'schema.property.forbidden'
  | 'schema.required.mismatch'
  | 'schema.keyword.unverified'
  | 'schema.unconstrained'
  | 'schema.depth.unverified'
  | 'ref.unresolved'
  | 'ref.cycle'
  | 'ref.siblings'

/** One difference between the contract and the derived document. */
export interface ContractFinding {
  readonly kind: FindingKind
  readonly code: FindingCode

  /** The operation, as `METHOD /path/{param}`. A path whose item could not be read is `* /path`. */
  readonly operation: string

  /**
   * A JSON pointer (RFC 6901) into the operation as the engine reads it, `''` being the operation
   * itself. It follows the OpenAPI operation object, with two differences that make it stable:
   * parameters are keyed by `<in>:<name>` instead of by position, and media types are keys, so
   * `/parameters/query:limit/schema/maximum` and
   * `/requestBody/content/application~1json/schema/properties/title/type` name the same place in both
   * documents whatever their order.
   */
  readonly pointer: string

  /** What the contract says there. Absent when the contract says nothing. */
  readonly expected?: unknown

  /** What the code (the derived document) says there. Absent when the code says nothing. */
  readonly observed?: unknown
}

/** The outcome of {@link compareContracts}. */
export interface ContractComparison {
  /** True when there is no `missing` and no `mismatch`. `extra` and `unverified` never make it false. */
  readonly ok: boolean

  /** How many findings of each kind. */
  readonly summary: Readonly<Record<FindingKind, number>>

  /** How many operations each document declares, and how many were found in both and compared. */
  readonly operations: { readonly contract: number, readonly derived: number, readonly compared: number }

  /** Every finding, sorted by operation, then pointer. */
  readonly findings: readonly ContractFinding[]
}

/** Options for {@link compareContracts}. */
export interface CompareContractsOptions {
  /**
   * The schema keywords left out before comparing. It replaces the default list, so extend
   * `DEFAULT_IGNORED_KEYS` rather than start from nothing. Naming a keyword the engine decides
   * (`format`, `pattern`...) turns that check off.
   */
  readonly ignoreKeys?: readonly string[]
}
