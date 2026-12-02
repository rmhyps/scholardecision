import { evaluators } from '../data/evaluators'
import { displayName } from '../types'
import type {
  CriterionVector,
  EvaluatorId,
  EvaluatorProfile,
  ReportSigner,
  TOPSISResult,
} from '../types'

export type {
  ApprovalPayload,
  ConsensusRecord,
  FinalDecision,
  ReportSigner,
} from '../types'

export const coordinator: EvaluatorId = 'kemahasiswaan'

export const approvalSteps = [
  'Menunggu Penilaian', 'Penilaian Selesai', 'Konsensus Selesai', 'Disahkan',
] as const

export type Phase = 0 | 1 | 2 | 3
export type TopsisByEvaluator = Readonly<Record<EvaluatorId, TOPSISResult | null>>

export interface PeriodDraft {
  code: string
  name: string
  startsOn: string
  endsOn: string
  quota: number
}

export function kendallW(topsis: TopsisByEvaluator) {
  const inputs = Object.values(topsis).flatMap((result) => (result ? [result.rankings] : []))
  if (inputs.length !== evaluators.length) return null
  const count = inputs[0].length
  const evaluatorsCount = inputs.length
  if (count < 2 || inputs.some((rows) => rows.length !== count)) return null

  const sums = new Map<string, number>()
  let tieCorrection = 0
  for (const rows of inputs) {
    const ties = new Map<number, number>()
    for (const { alternativeId, rank } of rows) {
      sums.set(alternativeId, (sums.get(alternativeId) ?? 0) + rank)
      ties.set(rank, (ties.get(rank) ?? 0) + 1)
    }
    for (const group of ties.values()) tieCorrection += group ** 3 - group
  }

  const expected = (evaluatorsCount * (count + 1)) / 2
  const sumSquares = [...sums.values()].reduce((sum, rankSum) => sum + (rankSum - expected) ** 2, 0)
  const denominator = evaluatorsCount ** 2 * (count ** 3 - count) - evaluatorsCount * tieCorrection
  return denominator > 0 ? (12 * sumSquares) / denominator : null
}

export function reportSigners(
  profiles: Readonly<Record<EvaluatorId, EvaluatorProfile>>,
  sessions: Readonly<Record<EvaluatorId, { weights: CriterionVector; submittedAt?: string | null }>>,
) {
  return evaluators.map(({ id, name }): ReportSigner => ({
    id,
    role: name,
    name: displayName(profiles[id]),
    weights: { ...sessions[id].weights },
    lockedAt: sessions[id].submittedAt ?? null,
  }))
}
