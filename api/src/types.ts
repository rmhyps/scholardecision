export const criterionIds = ['C1', 'C2', 'C3', 'C4', 'C5'] as const
export type CriterionId = (typeof criterionIds)[number]
export type CriterionVector = Readonly<Record<CriterionId, number>>

export const evaluatorIds = ['kemahasiswaan', 'dosen-wali', 'pengelola-beasiswa'] as const
export type EvaluatorId = (typeof evaluatorIds)[number]
export type DbRole = 'kemahasiswaan' | 'dosen_wali' | 'pengelola_beasiswa'

export const dbRoleToEvaluator: Record<DbRole, EvaluatorId> = {
  kemahasiswaan: 'kemahasiswaan',
  dosen_wali: 'dosen-wali',
  pengelola_beasiswa: 'pengelola-beasiswa',
}

export const evaluatorToDbRole: Record<EvaluatorId, DbRole> = {
  kemahasiswaan: 'kemahasiswaan',
  'dosen-wali': 'dosen_wali',
  'pengelola-beasiswa': 'pengelola_beasiswa',
}

export interface Alternative {
  id: string
  name: string
}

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
  nim: string
  program: string
  verified: boolean
  sourceId: number
  periodId: number
  referenceScores: CriterionVector
}

export type Matrix = Readonly<Partial<Record<string, Readonly<Partial<CriterionVector>>>>>
export type CompleteMatrix = Readonly<Record<string, CriterionVector>>

export interface TOPSISRanking {
  readonly alternativeId: string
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
  readonly alternativeId: string
  readonly pointsByEvaluator: Readonly<Record<EvaluatorId, number>>
  readonly totalPoints: number
  readonly rank: number
  readonly status: BordaStatus
}

export interface BordaResult {
  readonly quota: number
  readonly rankings: readonly BordaRanking[]
  readonly selected: readonly string[]
  readonly reserves: readonly string[]
  readonly pendingTie: readonly string[]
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

export type AssessmentStatus = 'draf' | 'terkunci'

export interface AssessmentSession {
  readonly status: AssessmentStatus
  readonly submittedAt: string | null
  readonly weights: CriterionVector
  readonly scores: CompleteMatrix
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

export interface AuditRecord {
  sequence: number
  recordedAt: string
  actor: EvaluatorId | 'sistem'
  category: 'kandidat' | 'akses' | 'profil' | 'bobot' | 'penilaian' | 'periode' | 'konsensus' | 'pengesahan'
  action: string
  detail: string
  status: 'Draf' | 'Terkunci' | 'Tervalidasi' | 'Perlu Tindakan'
  previousHash: string | null
  hash: string
}
