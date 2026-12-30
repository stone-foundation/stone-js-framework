import { Context, report } from './findings'
import { byCodePoint, escapeToken } from './json'
import { compareSchemas } from './schema'
import { BodyView, coversMedia, coversStatus, MediaView, OperationView, pairKeys } from './operations'

/**
 * Compare the media types two bodies carry, and the schema of each pair.
 *
 * @param context - The comparison in progress.
 * @param contract - The contract's media types.
 * @param derived - The derived document's media types.
 * @param pointer - Where the body is, inside the operation.
 * @param side - Whether this is the request body or a response.
 */
function compareMedia (
  context: Context,
  contract: MediaView,
  derived: MediaView,
  pointer: string,
  side: 'request' | 'response'
): void {
  const { pairs, contractOnly, derivedOnly } = pairKeys(contract.keys(), derived.keys(), coversMedia)
  const prefix = side === 'request' ? 'requestBody' : 'response'

  for (const type of contractOnly) {
    report(context, 'missing', `${prefix}.mediaType.missing`, `${pointer}/content/${escapeToken(type)}`, contract.get(type) ?? {})
  }
  for (const type of derivedOnly) {
    report(context, 'extra', `${prefix}.mediaType.extra`, `${pointer}/content/${escapeToken(type)}`, undefined, derived.get(type) ?? {})
  }
  for (const [contractType, derivedType] of pairs) {
    compareSchemas(
      context,
      contract.get(contractType) ?? {},
      derived.get(derivedType) ?? {},
      side,
      `${pointer}/content/${escapeToken(contractType)}/schema`
    )
  }
}

/**
 * Describe a body for a finding about its absence.
 *
 * @param body - The body.
 * @returns Whether it is required and which media types it carries.
 */
function describeBody (body: BodyView): { required: boolean, mediaTypes: string[] } {
  return { required: body.required, mediaTypes: [...body.media.keys()].sort(byCodePoint) }
}

/**
 * Compare the parameters of one operation: which exist, whether the code demands more than the
 * contract promised, and whether the types fit.
 *
 * @param context - The comparison in progress.
 * @param contract - The contract's operation.
 * @param derived - The derived operation.
 */
function compareParameters (context: Context, contract: OperationView, derived: OperationView): void {
  for (const key of [...new Set([...contract.parameters.keys(), ...derived.parameters.keys()])].sort(byCodePoint)) {
    const pointer = `/parameters/${escapeToken(key)}`
    const expected = contract.parameters.get(key)
    const observed = derived.parameters.get(key)

    // The key comes from one of the two operations, so at least one of them has the parameter.
    if (expected === undefined) {
      report(context, 'extra', 'parameter.extra', pointer, undefined, observed)
    } else if (observed === undefined) {
      report(context, 'missing', 'parameter.missing', pointer, expected)
    } else {
      // The code must accept every call the contract allows: a parameter it demands and the contract
      // leaves optional breaks that. The other way round, it merely accepts more.
      if (observed.required && !expected.required) {
        report(context, 'mismatch', 'parameter.required.mismatch', `${pointer}/required`, expected.required, observed.required)
      }
      compareSchemas(context, expected.schema ?? {}, observed.schema ?? {}, 'request', `${pointer}/schema`, true)
    }
  }
}

/**
 * Compare the request body of one operation.
 *
 * @param context - The comparison in progress.
 * @param contract - The contract's operation.
 * @param derived - The derived operation.
 */
function compareBody (context: Context, contract: OperationView, derived: OperationView): void {
  if (contract.body !== undefined && derived.body === undefined) {
    report(context, 'missing', 'requestBody.missing', '/requestBody', describeBody(contract.body))
  } else if (contract.body === undefined && derived.body !== undefined) {
    report(context, 'extra', 'requestBody.extra', '/requestBody', undefined, describeBody(derived.body))
  } else if (contract.body !== undefined && derived.body !== undefined) {
    if (derived.body.required && !contract.body.required) {
      report(context, 'mismatch', 'requestBody.required.mismatch', '/requestBody/required', contract.body.required, derived.body.required)
    }
    compareMedia(context, contract.body.media, derived.body.media, '/requestBody', 'request')
  }
}

/**
 * Compare two responses that answer the same status.
 *
 * @param context - The comparison in progress.
 * @param contract - The contract's media types.
 * @param derived - The derived media types.
 * @param pointer - Where the response is, inside the operation.
 */
function compareResponse (context: Context, contract: MediaView, derived: MediaView, pointer: string): void {
  if (contract.size > 0 && derived.size === 0) {
    // Most routes declare no response shape, and a derived document cannot tell "returns nothing"
    // from "does not say": that is not a promise broken, it is a promise nobody could check.
    report(context, 'unverified', 'response.body.undescribed', `${pointer}/content`, [...contract.keys()].sort(byCodePoint))
  } else if (contract.size === 0 && derived.size > 0) {
    report(context, 'extra', 'response.body.extra', `${pointer}/content`, undefined, [...derived.keys()].sort(byCodePoint))
  } else {
    compareMedia(context, contract, derived, pointer, 'response')
  }
}

/**
 * Compare the success responses of one operation.
 *
 * What the code produces must fit inside what the contract announces. Error responses are not looked
 * at: the derivation cannot see them.
 *
 * @param context - The comparison in progress.
 * @param contract - The contract's operation.
 * @param derived - The derived operation.
 */
function compareResponses (context: Context, contract: OperationView, derived: OperationView): void {
  const { pairs, contractOnly, derivedOnly } = pairKeys(contract.responses.keys(), derived.responses.keys(), coversStatus)

  for (const [contractStatus, derivedStatus] of pairs) {
    compareResponse(
      context,
      contract.responses.get(contractStatus) as MediaView,
      derived.responses.get(derivedStatus) as MediaView,
      `/responses/${contractStatus}`
    )
  }

  // A status the derivation did not read from the code is the generator's own default (`200`), and
  // a contract that answers `201` or `204` is not contradicted by a guess.
  const guessed = derivedOnly.every((status) => (derived.responses.get(status) as MediaView).size === 0)

  if (contractOnly.length > 0 && derivedOnly.length > 0 && guessed) {
    report(context, 'unverified', 'response.status.unverified', '/responses', contractOnly, derivedOnly)
    return
  }

  for (const status of contractOnly) {
    report(context, 'missing', 'response.missing', `/responses/${status}`, [...(contract.responses.get(status) as MediaView).keys()].sort(byCodePoint))
  }
  for (const status of derivedOnly) {
    // A contract with a `default` response may well be covering this one.
    const covered = contract.fallback
    report(context, covered ? 'unverified' : 'extra', covered ? 'response.default.unverified' : 'response.extra', `/responses/${status}`, undefined, [...(derived.responses.get(status) as MediaView).keys()].sort(byCodePoint))
  }
}

/**
 * Compare one operation both documents declare.
 *
 * @param context - The comparison in progress, bound to this operation.
 * @param contract - The contract's operation.
 * @param derived - The derived operation.
 */
export function compareOperation (context: Context, contract: OperationView, derived: OperationView): void {
  if (contract.operationId !== undefined && derived.operationId !== undefined && contract.operationId !== derived.operationId) {
    report(context, 'mismatch', 'operation.operationId.mismatch', '/operationId', contract.operationId, derived.operationId)
  }

  compareParameters(context, contract, derived)
  compareBody(context, contract, derived)
  compareResponses(context, contract, derived)
}
