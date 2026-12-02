import { useEffect, useRef, useState } from 'react'
import { MainLayout } from './components/layout/MainLayout'
import { Button } from './components/ui/Button'
import { evaluators } from './data/evaluators'
import { pages } from './pages'
import type { PageId } from './pages'
import { AssessmentFormPage } from './pages/AssessmentFormPage'
import type { AssessmentDraft } from './pages/AssessmentFormPage'
import { AuditPage } from './pages/AuditPage'
import { CandidatesPage } from './pages/CandidatesPage'
import { ConsensusPage } from './pages/ConsensusPage'
import { CriteriaPage } from './pages/CriteriaPage'
import { DashboardPage } from './pages/DashboardPage'
import { LoginPage } from './pages/LoginPage'
import { PeriodsPage } from './pages/PeriodsPage'
import { ProfilePage } from './pages/ProfilePage'
import { ReportsPage } from './pages/ReportsPage'
import { TopsisResultsPage } from './pages/TopsisResultsPage'
import { ValidationPage } from './pages/ValidationPage'
import { WeightsPage } from './pages/WeightsPage'
import type { WeightDraft } from './pages/WeightsPage'
import { useGDSS } from './state/GDSSContext'
import type { EvaluatorId } from './types'

const emptyAssessment: AssessmentDraft = { values: {}, savedAt: null }

export default function App() {
  const { authReady, evaluatorId, loading, loadError, backendState, logout, retryLoad } = useGDSS()
  const [activePage, setActivePage] = useState<PageId>('dashboard')
  const [weightDrafts, setWeightDrafts] = useState<Partial<Record<EvaluatorId, WeightDraft>>>({})
  const [assessmentDrafts, setAssessmentDrafts] = useState<Partial<Record<EvaluatorId, AssessmentDraft>>>({})
  const previousPage = useRef(activePage)

  useEffect(() => {
    const pageKey = !evaluatorId ? 'login' : activePage
    document.title = `${pages[pageKey].title} | ScholarDecision`
    if (previousPage.current === pageKey) return
    previousPage.current = pageKey
    window.scrollTo(0, 0)
    document.getElementById('page-title')?.focus({ preventScroll: true })
  }, [activePage, evaluatorId])

  if (!authReady || (evaluatorId && loading && !backendState)) {
    return (
      <main className="grid min-h-dvh place-items-center bg-slate-50 px-4">
        <div role="status" className="rounded-xl border border-slate-200 bg-white px-6 py-5 text-center shadow-sm">
          <p className="font-semibold text-navy-950">Memuat ruang kerja evaluasi...</p>
          <p className="mt-1 text-sm text-slate-600">Menghubungkan ke server basis data GDSS.</p>
        </div>
      </main>
    )
  }

  if (evaluatorId && loadError && !backendState) {
    return (
      <main className="grid min-h-dvh place-items-center bg-slate-50 px-4">
        <div role="alert" className="max-w-md space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h1 className="text-lg font-semibold text-navy-950">Koneksi ke Server Terputus</h1>
          <p className="text-sm text-slate-700">{loadError}</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => void retryLoad()}>Coba Lagi</Button>
            <Button variant="secondary" onClick={() => void logout()}>Keluar</Button>
          </div>
        </div>
      </main>
    )
  }

  if (!evaluatorId || !backendState || activePage === 'login') {
    return (
      <LoginPage
        onLogin={() => {
          setActivePage('dashboard')
        }}
      />
    )
  }

  const evaluator = evaluators.find(({ id }) => id === evaluatorId) ?? evaluators[0]
  const weightDraft = weightDrafts[evaluatorId] ?? {}

  function clearDrafts() {
    setWeightDrafts({})
    setAssessmentDrafts({})
  }

  async function handleLogout() {
    await logout()
    clearDrafts()
    setActivePage('login')
  }

  function renderPage() {
    switch (activePage) {
      case 'dashboard':
        return <DashboardPage evaluator={evaluator} onNavigate={setActivePage} />
      case 'data-mahasiswa':
        return <CandidatesPage />
      case 'kriteria':
        return <CriteriaPage evaluator={evaluator} />
      case 'bobot':
        return (
          <WeightsPage
            key={evaluator.id}
            evaluator={evaluator}
            draft={weightDraft}
            updateDraft={(update) => setWeightDrafts((previous) => ({
              ...previous, [evaluator.id]: update(previous[evaluator.id] ?? {}),
            }))}
          />
        )
      case 'penilaian':
        return (
          <AssessmentFormPage
            key={evaluator.id}
            evaluator={evaluator}
            draft={assessmentDrafts[evaluator.id] ?? emptyAssessment}
            hasUnsavedWeights={Object.keys(weightDraft).length > 0}
            updateDraft={(update) => setAssessmentDrafts((previous) => ({
              ...previous, [evaluator.id]: update(previous[evaluator.id] ?? emptyAssessment),
            }))}
          />
        )
      case 'topsis':
        return <TopsisResultsPage evaluator={evaluator} />
      case 'borda':
        return <ConsensusPage evaluator={evaluator} />
      case 'pengesahan':
        return <ValidationPage evaluator={evaluator} onReports={() => setActivePage('laporan')} onReset={clearDrafts} />
      case 'profil':
        return <ProfilePage key={evaluator.id} evaluator={evaluator} onLogout={() => void handleLogout()} />
      case 'periode':
        return <PeriodsPage evaluator={evaluator} onReset={clearDrafts} />
      case 'laporan':
        return <ReportsPage />
      case 'audit':
        return <AuditPage />
    }
  }

  return (
    <MainLayout
      activePage={activePage}
      evaluatorId={evaluatorId}
      onNavigate={setActivePage}
      onLogout={() => void handleLogout()}
    >
      {renderPage()}
    </MainLayout>
  )
}
