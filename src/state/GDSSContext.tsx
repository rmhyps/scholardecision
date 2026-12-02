import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { apiRequest, clearAuthToken, getAuthToken, HttpError, setAuthToken } from '../lib/api'
import { checkWeights } from '../lib/topsis'
import { evaluatorIds } from '../types'
import type {
  AssessmentSession,
  BackendState,
  CompleteMatrix,
  CriterionVector,
  EvaluatorId,
  GDSSDataset,
} from '../types'
import type { CandidateInput } from './gdssState'
import type { PeriodDraft } from '../lib/selectionWorkflow'

interface LoginResponse {
  token: string
  evaluatorId: EvaluatorId
  state: BackendState
}

interface MeResponse {
  evaluatorId: EvaluatorId
}

export interface ProfileUpdates {
  name: string
  email: string
  telephone: string
  photo: string | null
}

const emptyWeights: CriterionVector = { C1: 0, C2: 0, C3: 0, C4: 0, C5: 0 }
const emptySession: AssessmentSession = { status: 'draf', submittedAt: null, weights: emptyWeights, scores: {} }

const emptySessions: Readonly<Record<EvaluatorId, AssessmentSession>> = {
  kemahasiswaan: emptySession,
  'dosen-wali': emptySession,
  'pengelola-beasiswa': emptySession,
}

const emptyDataset: GDSSDataset = {
  alternatives: [],
  criteria: [],
  weights: { kemahasiswaan: emptyWeights, 'dosen-wali': emptyWeights, 'pengelola-beasiswa': emptyWeights },
  scores: { kemahasiswaan: {}, 'dosen-wali': {}, 'pengelola-beasiswa': {} },
  defaultQuota: 1,
}

interface GDSSContextValue {
  authReady: boolean
  evaluatorId: EvaluatorId | null
  loading: boolean
  refreshing: boolean
  loadError: string
  syncError: string
  busy: boolean
  backendState: BackendState | null
  dataset: GDSSDataset
  sessions: Readonly<Record<EvaluatorId, AssessmentSession>>
  quota: number
  quotaLocked: boolean
  weightValidation: Readonly<Record<EvaluatorId, ReturnType<typeof checkWeights>>>
  topsis: BackendState['topsis']
  borda: BackendState['borda']
  allLocked: boolean
  login: (email: string, password: string, remember: boolean) => Promise<EvaluatorId>
  logout: () => Promise<void>
  retryLoad: () => Promise<void>
  refreshState: () => Promise<void>
  clearSyncError: () => void
  setWeights: (weights: CriterionVector) => Promise<void>
  saveScores: (scores: CompleteMatrix, lock: boolean) => Promise<void>
  addCandidate: (input: CandidateInput) => Promise<void>
  deleteCandidate: (code: string) => Promise<void>
  changeQuota: (quota: number) => Promise<void>
  addDraft: (draft: PeriodDraft) => Promise<void>
  runConsensus: () => Promise<void>
  finalize: () => Promise<void>
  resetSystem: () => Promise<void>
  updateProfile: (updates: ProfileUpdates) => Promise<void>
  updatePassword: (current: string, next: string) => Promise<void>
}

const GDSSContext = createContext<GDSSContextValue | null>(null)

export function GDSSProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false)
  const [evaluatorId, setEvaluatorId] = useState<EvaluatorId | null>(null)
  const [backendState, setBackendState] = useState<BackendState | null>(null)
  const [loading, setLoading] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [syncError, setSyncError] = useState('')
  const [busy, setBusy] = useState(false)

  const hydrateSession = useCallback(async () => {
    const token = getAuthToken()
    if (!token) {
      setEvaluatorId(null)
      setBackendState(null)
      setLoadError('')
      setSyncError('')
      setAuthReady(true)
      return
    }
    setLoading(true)
    setLoadError('')
    try {
      const [me, state] = await Promise.all([
        apiRequest<MeResponse>('/api/auth/me'),
        apiRequest<BackendState>('/api/state'),
      ])
      setEvaluatorId(me.evaluatorId)
      setBackendState(state)
      setSyncError('')
    } catch (error) {
      if (error instanceof HttpError && error.status === 401) {
        clearAuthToken()
        setEvaluatorId(null)
        setBackendState(null)
      } else {
        setLoadError(error instanceof Error ? error.message : 'Gagal memuat data dari server.')
      }
    } finally {
      setLoading(false)
      setAuthReady(true)
    }
  }, [])

  useEffect(() => {
    void hydrateSession()
  }, [hydrateSession])

  const refreshState = useCallback(async () => {
    if (!getAuthToken() || refreshing) return
    setRefreshing(true)
    setSyncError('')
    try {
      const state = await apiRequest<BackendState>('/api/state')
      setBackendState(state)
    } catch (error) {
      if (error instanceof HttpError && error.status === 401) {
        clearAuthToken()
        setEvaluatorId(null)
        setBackendState(null)
      } else {
        setSyncError(error instanceof Error ? error.message : 'Gagal menyinkronkan data terbaru dari server.')
      }
    } finally {
      setRefreshing(false)
    }
  }, [refreshing])

  const mutate = useCallback(async (path: string, method: string, body?: unknown) => {
    setBusy(true)
    setSyncError('')
    try {
      const nextState = await apiRequest<BackendState>(path, {
        method,
        body: body !== undefined ? JSON.stringify(body) : undefined,
      })
      setBackendState(nextState)
    } catch (error) {
      if (error instanceof HttpError && error.status === 401) {
        clearAuthToken()
        setEvaluatorId(null)
        setBackendState(null)
      }
      throw error
    } finally {
      setBusy(false)
    }
  }, [])

  const login = useCallback(async (email: string, password: string, remember: boolean) => {
    setBusy(true)
    setLoadError('')
    setSyncError('')
    try {
      const result = await apiRequest<LoginResponse>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password, remember }),
      })
      setAuthToken(result.token, remember)
      setEvaluatorId(result.evaluatorId)
      setBackendState(result.state)
      return result.evaluatorId
    } finally {
      setBusy(false)
      setAuthReady(true)
    }
  }, [])

  const logout = useCallback(async () => {
    try {
      if (getAuthToken()) {
        await apiRequest('/api/auth/logout', { method: 'POST' })
      }
    } catch {
      // Tetap bersihkan token lokal saat server tidak merespons.
    } finally {
      clearAuthToken()
      setEvaluatorId(null)
      setBackendState(null)
      setLoadError('')
      setSyncError('')
    }
  }, [])

  const dataset = useMemo<GDSSDataset>(() => {
    if (!backendState) return emptyDataset
    return {
      alternatives: backendState.alternatives,
      criteria: backendState.criteria,
      weights: {
        kemahasiswaan: backendState.sessions.kemahasiswaan.weights,
        'dosen-wali': backendState.sessions['dosen-wali'].weights,
        'pengelola-beasiswa': backendState.sessions['pengelola-beasiswa'].weights,
      },
      scores: {
        kemahasiswaan: backendState.sessions.kemahasiswaan.scores,
        'dosen-wali': backendState.sessions['dosen-wali'].scores,
        'pengelola-beasiswa': backendState.sessions['pengelola-beasiswa'].scores,
      },
      defaultQuota: backendState.quota,
    }
  }, [backendState])

  const defaultValidation = useMemo(() => Object.fromEntries(
    evaluatorIds.map((id) => [id, checkWeights(emptyWeights)]),
  ) as Record<EvaluatorId, ReturnType<typeof checkWeights>>, [])

  const value = useMemo<GDSSContextValue>(() => ({
    authReady,
    evaluatorId,
    loading,
    refreshing,
    loadError,
    syncError,
    busy,
    backendState,
    dataset,
    sessions: backendState?.sessions ?? emptySessions,
    quota: backendState?.quota ?? 1,
    quotaLocked: backendState?.quotaLocked ?? false,
    weightValidation: backendState?.weightValidation ?? defaultValidation,
    topsis: backendState?.topsis ?? { kemahasiswaan: null, 'dosen-wali': null, 'pengelola-beasiswa': null },
    borda: backendState?.borda ?? null,
    allLocked: backendState?.allLocked ?? false,
    login,
    logout,
    retryLoad: hydrateSession,
    refreshState,
    clearSyncError: () => setSyncError(''),
    setWeights: (weights) => mutate('/api/sessions/weights', 'PUT', { weights }),
    saveScores: (scores, lock) => mutate('/api/sessions/scores', 'PUT', { scores, lock }),
    addCandidate: (input) => mutate('/api/candidates', 'POST', input),
    deleteCandidate: (code) => mutate('/api/candidates/' + encodeURIComponent(code), 'DELETE'),
    changeQuota: (quota) => mutate('/api/period/quota', 'PUT', { quota }),
    addDraft: (draft) => mutate('/api/periods', 'POST', draft),
    runConsensus: () => mutate('/api/consensus', 'POST'),
    finalize: () => mutate('/api/finalize', 'POST'),
    resetSystem: () => mutate('/api/reset', 'POST'),
    updateProfile: (updates) => mutate('/api/profile', 'PUT', updates),
    updatePassword: (current, next) => mutate('/api/password', 'PUT', { current, next }),
  }), [authReady, evaluatorId, loading, refreshing, loadError, syncError, busy, backendState, dataset, defaultValidation, login, logout, hydrateSession, refreshState, mutate])

  return <GDSSContext.Provider value={value}>{children}</GDSSContext.Provider>
}

export function useGDSS() {
  const context = useContext(GDSSContext)
  if (!context) throw new Error('useGDSS harus dipakai di dalam GDSSProvider.')
  return context
}
