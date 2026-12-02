import { criterionIds, evaluatorIds } from './types.js'
import type {
  Alternative,
  BordaRanking,
  BordaResult,
  Criterion,
  CriterionId,
  CriterionVector,
  EvaluatorId,
  Matrix,
  TOPSISResult,
} from './types.js'

function rankByScore<Row extends { alternativeId: string }>(
  rows: readonly Row[],
  getScore: (row: Row) => number,
) {
  const ordered = [...rows].sort(
    (left, right) => getScore(right) - getScore(left) || left.alternativeId.localeCompare(right.alternativeId),
  )
  const ranked: { row: Row; firstRank: number; lastRank: number }[] = []

  for (let start = 0; start < ordered.length;) {
    const anchor = getScore(ordered[start])
    let end = start + 1
    while (end < ordered.length && getScore(ordered[end]) === anchor) {
      end += 1
    }
    for (let index = start; index < end; index += 1) {
      ranked.push({ row: ordered[index], firstRank: start + 1, lastRank: end })
    }
    start = end
  }

  return ranked
}

function mapCriteria(getValue: (id: CriterionId) => number): CriterionVector {
  return {
    C1: getValue('C1'),
    C2: getValue('C2'),
    C3: getValue('C3'),
    C4: getValue('C4'),
    C5: getValue('C5'),
  }
}

export function checkWeights(weights: CriterionVector) {
  const values = criterionIds.map((id) => weights[id])
  const total = values.reduce((sum, weight) => sum + weight, 0)
  const inRange = values.every((weight) => Number.isFinite(weight) && weight >= 0 && weight <= 1)
  return { total, inRange, valid: inRange && Math.abs(total - 1) < 1e-10 }
}

export function calculateTOPSIS({
  evaluatorId,
  alternatives,
  criteria,
  scores,
  weights,
}: {
  evaluatorId: EvaluatorId
  alternatives: readonly Alternative[]
  criteria: readonly Criterion[]
  scores: Matrix
  weights: CriterionVector
}): TOPSISResult {
  if (!alternatives.length || new Set(alternatives.map(({ id }) => id)).size !== alternatives.length) {
    throw new RangeError('Daftar alternatif harus terisi dan kodenya unik.')
  }
  const directions = new Map(criteria.map(({ id, direction }) => [id, direction]))
  if (criteria.length !== criterionIds.length || criterionIds.some((id) => !directions.has(id))) {
    throw new RangeError('TOPSIS membutuhkan satu definisi untuk setiap kriteria C1-C5.')
  }
  if (!checkWeights(weights).valid) {
    throw new RangeError('Setiap bobot harus berada di rentang 0-1 dan totalnya 1.')
  }

  const rows = alternatives.map(({ id }) => ({
    id,
    values: mapCriteria((criterionId) => {
      const score = scores[id]?.[criterionId]
      if (score === undefined || !Number.isFinite(score) || score < 0) {
        throw new RangeError(`Nilai ${id}/${criterionId} harus berupa angka nonnegatif.`)
      }
      return score
    }),
  }))

  const norms = mapCriteria((criterionId) => {
    const norm = Math.hypot(...rows.map(({ values }) => values[criterionId]))
    if (!Number.isFinite(norm)) {
      throw new RangeError(`Norma ${criterionId} melebihi rentang angka yang didukung.`)
    }
    return norm
  })
  const normalizedRows = rows.map(({ id, values }) => ({
    id,
    values: mapCriteria((criterionId) => (norms[criterionId] === 0 ? 0 : values[criterionId] / norms[criterionId])),
  }))
  const weightedRows = normalizedRows.map(({ id, values }) => ({
    id,
    values: mapCriteria((criterionId) => values[criterionId] * weights[criterionId]),
  }))

  const idealPositive = mapCriteria((criterionId) => {
    const values = weightedRows.map((row) => row.values[criterionId])
    return directions.get(criterionId) === 'cost' ? Math.min(...values) : Math.max(...values)
  })
  const idealNegative = mapCriteria((criterionId) => {
    const values = weightedRows.map((row) => row.values[criterionId])
    return directions.get(criterionId) === 'cost' ? Math.max(...values) : Math.min(...values)
  })

  const distances = weightedRows.map(({ id, values }) => {
    const distancePositive = Math.hypot(...criterionIds.map((key) => values[key] - idealPositive[key]))
    const distanceNegative = Math.hypot(...criterionIds.map((key) => values[key] - idealNegative[key]))
    const distanceSum = distancePositive + distanceNegative
    return {
      alternativeId: id,
      distancePositive,
      distanceNegative,
      preference: distanceSum === 0 ? 0.5 : distanceNegative / distanceSum,
    }
  })

  return {
    evaluatorId,
    norms,
    normalized: Object.fromEntries(normalizedRows.map(({ id, values }) => [id, values])),
    weighted: Object.fromEntries(weightedRows.map(({ id, values }) => [id, values])),
    idealPositive,
    idealNegative,
    rankings: rankByScore(distances, (row) => row.preference).map(({ row, firstRank, lastRank }) => ({
      ...row,
      rank: (firstRank + lastRank) / 2,
    })),
  }
}

export function calculateBorda(results: Readonly<Record<EvaluatorId, TOPSISResult>>, quota: number): BordaResult {
  const firstResult = results[evaluatorIds[0]]
  const alternativeIds = firstResult?.rankings.map(({ alternativeId }) => alternativeId) ?? []
  const count = alternativeIds.length
  if (!Number.isInteger(quota) || quota < 1 || quota > count) {
    throw new RangeError('Kuota harus berupa bilangan bulat dari 1 sampai jumlah kandidat.')
  }

  const ranksByEvaluator = Object.fromEntries(evaluatorIds.map((evaluatorId) => {
    const result = results[evaluatorId]
    const ranks = new Map(result?.rankings.map(({ alternativeId, rank }) => [alternativeId, rank]))
    if (
      result?.evaluatorId !== evaluatorId
      || result.rankings.length !== count
      || ranks.size !== count
      || alternativeIds.some((id) => {
        const rank = ranks.get(id)
        return rank === undefined || rank < 1 || rank > count || !Number.isInteger(rank * 2)
      })
    ) {
      throw new RangeError(`Peringkat ${evaluatorId} harus mencakup daftar kandidat yang sama tanpa duplikasi.`)
    }
    return [evaluatorId, ranks]
  })) as Record<EvaluatorId, Map<string, number>>

  const totals = alternativeIds.map((alternativeId) => {
    const pointsByEvaluator = Object.fromEntries(evaluatorIds.map((evaluatorId) => [
      evaluatorId, count - ranksByEvaluator[evaluatorId].get(alternativeId)!,
    ])) as Record<EvaluatorId, number>
    const totalPoints = evaluatorIds.reduce((sum, id) => sum + pointsByEvaluator[id], 0)
    return { alternativeId, pointsByEvaluator, totalPoints }
  })

  const rankings = rankByScore(totals, (row) => row.totalPoints).map<BordaRanking>(({ row, firstRank, lastRank }) => {
    let status: BordaRanking['status'] = 'cadangan'
    if (lastRank <= quota) status = 'lolos'
    else if (firstRank <= quota) status = 'perlu-penyelesaian-seri'
    return { ...row, rank: firstRank, status }
  })

  return {
    quota,
    rankings,
    selected: rankings.filter((row) => row.status === 'lolos').map((row) => row.alternativeId),
    reserves: rankings.filter((row) => row.status === 'cadangan').map((row) => row.alternativeId),
    pendingTie: rankings.filter((row) => row.status === 'perlu-penyelesaian-seri').map((row) => row.alternativeId),
  }
}

export function kendallW(topsis: Readonly<Record<EvaluatorId, TOPSISResult | null>>) {
  const inputs = Object.values(topsis).flatMap((result) => (result ? [result.rankings] : []))
  if (inputs.length !== evaluatorIds.length) return null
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
