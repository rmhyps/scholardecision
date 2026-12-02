import { createContext, useContext } from 'react'
import type { ReactNode } from 'react'
import type { Phase } from '../lib/selectionWorkflow'
import type {
  AuditRecord,
  ConsensusRecord,
  EvaluatorId,
  EvaluatorProfile,
  FinalDecision,
  PeriodRecord,
} from '../types'
import { useGDSS } from './GDSSContext'
import type { ProfileUpdates } from './GDSSContext'
import type { CandidateInput } from './gdssState'
import type { PeriodDraft } from '../lib/selectionWorkflow'

interface SelectionContextValue {
  activePeriod: PeriodRecord | null
  periods: readonly PeriodRecord[]
  profiles: Readonly<Record<EvaluatorId, EvaluatorProfile>> | null
  lastLogin: Readonly<Partial<Record<EvaluatorId, string>>>
  finalDecision: FinalDecision | null
  consensus: ConsensusRecord | null
  phase: Phase
  busy: boolean
  audit: readonly AuditRecord[]
  integrity: 'Memeriksa' | 'Terverifikasi' | 'Gagal'
  auditError: string
  authenticate: (email: string, password: string, remember: boolean) => Promise<EvaluatorId>
  updateProfile: (updates: ProfileUpdates) => Promise<void>
  updatePassword: (current: string, next: string) => Promise<void>
  addCandidate: (input: CandidateInput) => Promise<void>
  deleteCandidate: (candidateId: string) => Promise<void>
  addDraft: (draft: PeriodDraft) => Promise<void>
  changeQuota: (quota: number) => Promise<void>
  runConsensus: () => Promise<void>
  finalize: () => Promise<void>
  resetSystem: () => Promise<void>
}

const SelectionContext = createContext<SelectionContextValue | null>(null)

export function SelectionProvider({ children }: { children: ReactNode }) {
  const {
    backendState,
    allLocked,
    busy,
    login,
    updateProfile,
    updatePassword,
    addCandidate,
    deleteCandidate,
    addDraft,
    changeQuota,
    runConsensus,
    finalize,
    resetSystem,
  } = useGDSS()

  const consensus = backendState?.consensus ?? null
  const finalDecision = backendState?.finalDecision ?? null
  const phase: Phase = finalDecision ? 3 : consensus ? 2 : allLocked ? 1 : 0

  return (
    <SelectionContext.Provider value={{
      activePeriod: backendState?.activePeriod ?? null,
      periods: backendState?.periods ?? [],
      profiles: backendState?.profiles ?? null,
      lastLogin: backendState?.lastLogin ?? {},
      finalDecision,
      consensus,
      phase,
      busy,
      audit: backendState?.audit ?? [],
      integrity: backendState?.integrity ?? 'Memeriksa',
      auditError: backendState?.integrity === 'Gagal' ? 'Integritas rantai SHA-256 tidak cocok.' : '',
      authenticate: login,
      updateProfile,
      updatePassword,
      addCandidate,
      deleteCandidate,
      addDraft,
      changeQuota,
      runConsensus,
      finalize,
      resetSystem,
    }}>
      {children}
    </SelectionContext.Provider>
  )
}

export function useSelection() {
  const value = useContext(SelectionContext)
  if (!value) throw new Error('SelectionProvider belum terpasang.')
  return value
}
