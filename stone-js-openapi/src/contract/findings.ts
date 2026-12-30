import { byCodePoint, Side } from './json'
import { ContractFinding, ContractComparison, FindingCode, FindingKind } from './types'

/** Which side must fit inside the other. */
export type Direction = 'request' | 'response'

/** What a comparison carries while it walks one operation. */
export interface Context {
  readonly contract: Side
  readonly derived: Side
  readonly operation: string
  readonly findings: ContractFinding[]
  /** The pairs of references being compared right now, so a recursive type ends instead of looping. */
  readonly assumed: Set<string>
}

/**
 * Record a finding.
 *
 * The values are copied: a finding is data the caller keeps, and it must not hold a piece of either
 * input, which the caller may go on to change.
 *
 * @param context - The comparison in progress.
 * @param kind - What kind of difference.
 * @param code - The stable name of the finding.
 * @param pointer - Where, inside the operation.
 * @param expected - What the contract says.
 * @param observed - What the code says.
 */
export function report (
  context: Context,
  kind: FindingKind,
  code: FindingCode,
  pointer: string,
  expected?: unknown,
  observed?: unknown
): void {
  context.findings.push({
    kind,
    code,
    operation: context.operation,
    pointer,
    ...(expected === undefined ? {} : { expected: structuredClone(expected) }),
    ...(observed === undefined ? {} : { observed: structuredClone(observed) })
  })
}

/**
 * Order findings by operation, then pointer, then code, so the output never depends on the order
 * the documents happened to be written in.
 *
 * @param findings - The findings.
 * @returns A new, sorted list.
 */
export function sortFindings (findings: readonly ContractFinding[]): ContractFinding[] {
  return [...findings].sort((left, right) => {
    const order = [
      byCodePoint(left.operation, right.operation),
      byCodePoint(left.pointer, right.pointer),
      byCodePoint(left.code, right.code)
    ]
    return order.find((difference) => difference !== 0) ?? 0
  })
}

/**
 * Count findings per kind.
 *
 * @param findings - The findings.
 * @returns The summary.
 */
export function summarise (findings: readonly ContractFinding[]): ContractComparison['summary'] {
  const summary = { missing: 0, mismatch: 0, extra: 0, unverified: 0 }
  for (const finding of findings) { summary[finding.kind] += 1 }
  return summary
}
