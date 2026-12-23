/**
 * Compare a contract with the document derived from the code, and say where they drift apart.
 *
 * This is the engine behind a drift check: the contract is what was asked for, the derived document
 * is what the code declares, and every difference is a finding. It is pure. It reads two documents and
 * returns a result: no file, no network, no application booted, and neither input is changed.
 *
 * It is deliberately **not** exported from the package entry point: it is reachable by relative import
 * and by tests only, and what to expose (and under which name) is decided with the command that will
 * use it.
 *
 * The policy is that "unverified" beats a false positive. A difference is only reported as a
 * `missing` or a `mismatch` when it is certain; whatever cannot be decided (a `oneOf` that differs, a
 * `pattern`, a schema one side leaves empty, a reference that leads nowhere) is reported as
 * `unverified`, with where, and never as a mismatch.
 *
 * What is compared:
 *
 * - **Operations**: a method and a normalised path (`:id` is `{id}`). `operationId` is compared when
 *   both sides have one.
 * - **Parameters**: name, place, whether required, and type. The code must accept every call the
 *   contract allows.
 * - **Request body**: the code must accept everything the contract promises, so the contract's schema
 *   must fit inside the code's.
 * - **Success responses (2xx)**: the code must produce nothing the contract does not announce, so the
 *   code's schema must fit inside the contract's. Error responses and `default` are not looked at.
 *
 * What is not compared: `servers`, `info`, `tags`, security requirements, callbacks, webhooks, error
 * responses, and any text (`title`, `description`, `summary`, examples).
 *
 * @module
 */
import { sortFindings, summarise } from './findings'
import { byCodePoint, isObject, JsonObject, Side } from './json'
import { compareOperation } from './compareOperation'
import { Notice, OperationView, readOperations } from './operations'
import { CompareContractsOptions, ContractComparison, ContractFinding } from './types'

/**
 * The schema keywords left out before comparing, unless the caller says otherwise.
 *
 * Text and examples, which say nothing a client can rely on, and the annotations that change no
 * validation (`default`, `deprecated`, `readOnly`, `writeOnly`, `xml`). Vendor extensions (`x-...`) are
 * always left out as well.
 */
export const DEFAULT_IGNORED_KEYS: readonly string[] = [
  'title',
  'description',
  'summary',
  'example',
  'examples',
  'externalDocs',
  'tags',
  'default',
  'deprecated',
  'readOnly',
  'writeOnly',
  'xml',
  '$comment',
  '$schema',
  '$id',
  'contentEncoding',
  'contentMediaType'
]

/**
 * Read a document into a private copy.
 *
 * Going through JSON is what makes the comparison about what a document says once written down, and
 * what makes it safe: nothing a later step does can reach the caller's object, and a function or an
 * `undefined` that has no place in a document is gone, as it would be in the file.
 *
 * @param document - The document, as given.
 * @param name - Which one, for the error.
 * @returns A copy.
 */
function copyOf (document: unknown, name: string): JsonObject {
  if (!isObject(document)) {
    throw new TypeError(`compareContracts: the ${name} must be an OpenAPI document (an object).`)
  }

  try {
    return JSON.parse(JSON.stringify(document)) as JsonObject
  } catch (error) {
    throw new TypeError(`compareContracts: the ${name} cannot be written as JSON, so it is not a document.`, { cause: error })
  }
}

/**
 * Describe an operation for a finding about its absence.
 *
 * @param operation - The operation.
 * @returns What it declares, in short.
 */
function describe (operation: OperationView): Record<string, unknown> {
  return {
    ...(operation.operationId === undefined ? {} : { operationId: operation.operationId }),
    parameters: [...operation.parameters.keys()].sort(byCodePoint),
    ...(operation.body === undefined ? {} : { requestBody: [...operation.body.media.keys()].sort(byCodePoint) }),
    responses: [...operation.responses.keys()].sort(byCodePoint)
  }
}

/**
 * Turn what could not be followed into findings.
 *
 * @param findings - Where to record them.
 * @param notices - What could not be followed.
 * @param side - Which document it came from.
 */
function reportNotices (findings: ContractFinding[], notices: readonly Notice[], side: 'contract' | 'derived'): void {
  for (const { operation, pointer, code, ref } of notices) {
    findings.push({
      kind: 'unverified',
      code,
      operation,
      pointer,
      ...(side === 'contract' ? { expected: ref } : { observed: ref })
    })
  }
}

/**
 * Compare a contract with the document derived from the code.
 *
 * Both are OpenAPI documents, 3.0 or 3.1 in any mix, as parsed JSON. The result lists every
 * difference, sorted by operation then pointer, so it is the same on every run.
 *
 * @param contract - The contract: what was asked for.
 * @param derived - The document derived from the code: what the code declares.
 * @param options - Options.
 * @returns The comparison.
 * @throws {TypeError} When either input is not an object that can be written as JSON.
 */
export function compareContracts (
  contract: unknown,
  derived: unknown,
  options: CompareContractsOptions = {}
): ContractComparison {
  const ignored = new Set(options.ignoreKeys ?? DEFAULT_IGNORED_KEYS)
  const contractSide: Side = { doc: copyOf(contract, 'contract'), ignored }
  const derivedSide: Side = { doc: copyOf(derived, 'derived document'), ignored }

  const read = { contract: readOperations(contractSide), derived: readOperations(derivedSide) }
  const findings: ContractFinding[] = []

  reportNotices(findings, read.contract.notices, 'contract')
  reportNotices(findings, read.derived.notices, 'derived')

  let compared = 0

  for (const key of [...new Set([...read.contract.operations.keys(), ...read.derived.operations.keys()])].sort(byCodePoint)) {
    const expected = read.contract.operations.get(key)
    const observed = read.derived.operations.get(key)

    // The key comes from one of the two documents, so at least one of them has the operation.
    if (expected === undefined) {
      findings.push({ kind: 'extra', code: 'operation.extra', operation: key, pointer: '', observed: describe(observed as OperationView) })
    } else if (observed === undefined) {
      findings.push({ kind: 'missing', code: 'operation.missing', operation: key, pointer: '', expected: describe(expected) })
    } else {
      compared += 1
      compareOperation({ contract: contractSide, derived: derivedSide, operation: key, findings, assumed: new Set() }, expected, observed)
    }
  }

  const sorted = sortFindings(findings)
  const summary = summarise(sorted)

  return {
    ok: summary.missing === 0 && summary.mismatch === 0,
    summary,
    operations: { contract: read.contract.operations.size, derived: read.derived.operations.size, compared },
    findings: sorted
  }
}
