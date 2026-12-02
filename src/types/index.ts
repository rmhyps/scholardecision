export interface Alternative {
  id: string
  name: string
}

export const criterionIds = ['C1', 'C2', 'C3', 'C4', 'C5'] as const
export type CriterionId = (typeof criterionIds)[number]
export type CriterionVector = Readonly<Record<CriterionId, number>>

export interface Criterion {
  id: CriterionId
  name: string
  direction: 'benefit' | 'cost'
}

export interface CriterionDefinition extends Criterion {
  unit: string
  min: number
  max: number
  description: string
}

export interface Candidate extends Alternative {
  nim?: string
  program?: string
  verified?: boolean
  sourceId: number
  periodId: number
  referenceScores: CriterionVector
}

export const evaluatorIds = ['kemahasiswaan', 'dosen-wali', 'pengelola-beasiswa'] as const
export type EvaluatorId = (typeof evaluatorIds)[number]

export interface Evaluator {
  id: EvaluatorId
  name: string
}

export interface EvaluatorProfile {
  id: EvaluatorId
  name: string
  title: string
  email: string
  telephone: string
  employeeId: string
  unit: string
  photo: string | null
}

export function displayName(profile: Pick<EvaluatorProfile, 'name' | 'title'>) {
  return [profile.name, profile.title].filter(Boolean).join(', ')
}

export type Matrix = Readonly<
  Partial<Record<Alternative['id'], Readonly<Partial<CriterionVector>>>>
>

export type CompleteMatrix = Readonly<Record<Alternative['id'], CriterionVector>>

export interface GDSSDataset {
  readonly alternatives: readonly Candidate[]
  readonly criteria: readonly CriterionDefinition[]
  readonly weights: Readonly<Record<EvaluatorId, CriterionVector>>
  readonly scores: Readonly<Record<EvaluatorId, CompleteMatrix>>
  readonly defaultQuota: number
}

export type AssessmentStatus = 'draf' | 'terkunci'

export interface AssessmentSession {
  readonly status: AssessmentStatus
  readonly submittedAt?: string | null
  readonly weights: CriterionVector
  readonly scores: CompleteMatrix
}

export interface TOPSISRanking {
  readonly alternativeId: Alternative['id']
  readonly distancePositive: number
  readonly distanceNegative: number
  readonly preference: number
  readonly rank: number
}

export interface TOPSISResult {
  readonly evaluatorId: EvaluatorId
  readonly norms: CriterionVector
  readonly normalized: CompleteMatrix
  readonly weighted: CompleteMatrix
  readonly idealPositive: CriterionVector
  readonly idealNegative: CriterionVector
  readonly rankings: readonly TOPSISRanking[]
}

export type BordaStatus = 'lolos' | 'cadangan' | 'perlu-penyelesaian-seri'

export interface BordaRanking {
  readonly alternativeId: Alternative['id']
  readonly pointsByEvaluator: Readonly<Record<EvaluatorId, number>>
  readonly totalPoints: number
  readonly rank: number
  readonly status: BordaStatus
}

export interface BordaResult {
  readonly quota: number
  readonly rankings: readonly BordaRanking[]
  readonly selected: readonly Alternative['id'][]
  readonly reserves: readonly Alternative['id'][]
  readonly pendingTie: readonly Alternative['id'][]
}

export interface PeriodRecord {
  id: number
  code: string
  name: string
  startsOn: string
  endsOn: string
  quota: number
  status: 'Aktif' | 'Selesai' | 'Draf'
}

export type AuditCategory =
  | 'kandidat'
  | 'akses'
  | 'profil'
  | 'bobot'
  | 'penilaian'
  | 'periode'
  | 'konsensus'
  | 'pengesahan'

export type AuditStatus = 'Draf' | 'Terkunci' | 'Tervalidasi' | 'Perlu Tindakan'

export interface AuditEvent {
  actor: EvaluatorId | 'sistem'
  category: AuditCategory
  action: string
  detail: string
  status: AuditStatus
}

export type AuditRecord = Readonly<AuditEvent & {
  sequence: number
  recordedAt: string
  previousHash: string | null
  hash: string
}>

export interface ConsensusRecord {
  readonly borda: BordaResult
  readonly ranAt: string
}

export interface ReportSigner {
  readonly id: EvaluatorId
  readonly role: string
  readonly name: string
  readonly weights: CriterionVector
  readonly lockedAt: string | null
}

export interface ApprovalPayload {
  readonly number: string
  readonly periodCode: string
  readonly periodName: string
  readonly ranAt: string
  readonly approvedAt: string
  readonly approvedBy: EvaluatorId
  readonly concordance: number | null
  readonly borda: BordaResult
  readonly signers: readonly ReportSigner[]
}

export interface FinalDecision {
  readonly payload: ApprovalPayload
  readonly hash: string
  readonly signatures: readonly { evaluatorId: EvaluatorId; signature: string; publicKey: JsonWebKey }[]
}

export interface BackendState {
  activePeriod: PeriodRecord
  periods: PeriodRecord[]
  profiles: Readonly<Record<EvaluatorId, EvaluatorProfile>>
  lastLogin: Readonly<Partial<Record<EvaluatorId, string>>>
  criteria: CriterionDefinition[]
  alternatives: Candidate[]
  sessions: Readonly<Record<EvaluatorId, AssessmentSession>>
  quota: number
  quotaLocked: boolean
  weightValidation: Readonly<Record<EvaluatorId, { total: number; inRange: boolean; valid: boolean }>>
  topsis: Readonly<Record<EvaluatorId, TOPSISResult | null>>
  borda: BordaResult | null
  allLocked: boolean
  consensus: ConsensusRecord | null
  finalDecision: FinalDecision | null
  audit: readonly AuditRecord[]
  integrity: 'Memeriksa' | 'Terverifikasi' | 'Gagal'
}
