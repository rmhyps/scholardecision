import { AlertTriangle, ArrowRight } from 'lucide-react'
import { evaluators } from '../data/evaluators'
import { formatWIB } from '../lib/auditTrail'
import { approvalSteps, coordinator } from '../lib/selectionWorkflow'
import { useGDSS } from '../state/GDSSContext'
import { useSelection } from '../state/SelectionContext'
import type { Evaluator } from '../types'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { WorkflowStepper } from '../components/ui/WorkflowStepper'
import { pages } from './index'
import type { PageId } from './index'

interface DashboardPageProps {
  evaluator: Evaluator
  onNavigate: (page: PageId) => void
}

export function DashboardPage({ evaluator, onNavigate }: DashboardPageProps) {
  const { dataset: { alternatives, criteria }, sessions, weightValidation, quota, borda, allLocked } = useGDSS()
  const { activePeriod, consensus, finalDecision, phase } = useSelection()

  const lockedCount = evaluators.filter(({ id }) => sessions[id].status === 'terkunci').length
  const ownLocked = sessions[evaluator.id].status === 'terkunci'
  const ownWeightsValid = weightValidation[evaluator.id].valid
  const isCoordinator = evaluator.id === coordinator

  const nextAction: { label: string; detail: string; target: Exclude<PageId, 'logout'> } =
    !alternatives.length
      ? {
          label: 'Tambah Calon Mahasiswa',
          detail: 'Tambahkan data kandidat sebelum memulai penilaian matriks.',
          target: 'data-mahasiswa',
        }
      : !ownWeightsValid
        ? {
            label: 'Sesuaikan Bobot Kriteria',
            detail: 'Total bobot penilai Anda harus tepat 100% sebelum mengunci nilai.',
            target: 'bobot',
          }
        : !ownLocked
          ? {
              label: 'Buka Form Penilaian',
              detail: 'Periksa matriks nilai dan kunci sesi penilaian TOPSIS Anda.',
              target: 'penilaian',
            }
          : allLocked && !consensus
            ? isCoordinator
              ? {
                  label: 'Jalankan Konsensus Borda',
                  detail: 'Ketiga penilai sudah terkunci. Jalankan konsensus untuk mengunci peringkat kelompok.',
                  target: 'pengesahan',
                }
              : {
                  label: 'Lihat Konsensus Borda',
                  detail: 'Seluruh penilai sudah terkunci dan menunggu eksekusi konsensus oleh Kemahasiswaan.',
                  target: 'borda',
                }
            : consensus && !finalDecision
              ? isCoordinator
                ? {
                    label: 'Sahkan Hasil Seleksi',
                    detail: 'Tinjau kandidat masuk kuota dan terbitkan berita acara resmi.',
                    target: 'pengesahan',
                  }
                : {
                    label: 'Tinjau Konsensus Borda',
                    detail: 'Konsensus Borda selesai dan menunggu pengesahan akhir dari Kemahasiswaan.',
                    target: 'borda',
                  }
              : finalDecision
                ? {
                    label: 'Buka Berita Acara',
                    detail: `Keputusan ${finalDecision.payload.number} telah disahkan dan siap dicetak.`,
                    target: 'laporan',
                  }
                : {
                    label: 'Lihat Hasil TOPSIS',
                    detail: 'Sesi Anda sudah terkunci. Pantau hasil TOPSIS sambil menunggu penilai lainnya.',
                    target: 'topsis',
                  }

  const quickRoutes: readonly Exclude<PageId, 'logout'>[] = isCoordinator
    ? ['data-mahasiswa', 'bobot', 'penilaian', 'topsis', 'borda', 'pengesahan']
    : ['data-mahasiswa', 'bobot', 'penilaian', 'topsis', 'borda']

  return (
    <div className="space-y-6">
      <section aria-labelledby="page-title" className="rounded-xl bg-navy-950 px-5 py-6 text-white sm:p-8">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0">
            <p className="text-xs font-medium text-teal-200">
              Periode aktif{activePeriod?.code ? ` · ${activePeriod.code}` : ''}
            </p>
            <h1 id="page-title" tabIndex={-1} className="mt-2 text-2xl font-semibold tracking-tight focus-visible:outline-teal-300 sm:text-3xl">
              Seleksi Beasiswa
            </h1>
            <p className="mt-1.5 text-sm text-slate-200 sm:text-base">{activePeriod?.name ?? '-'}</p>
            <p className="mt-3 text-sm text-slate-200">
              Penilai aktif: <strong className="font-semibold text-white">{evaluator.name}</strong>
              {' · '}
              <span className="tabular-nums">{lockedCount} / {evaluators.length}</span> penilai terkunci
            </p>
          </div>
          <div className="w-full max-w-md rounded-lg border border-slate-600 bg-navy-900 p-4 lg:w-80 lg:shrink-0">
            <p className="text-xs font-medium text-teal-200">Langkah berikutnya</p>
            <p className="mt-1 text-sm leading-relaxed text-slate-100">{nextAction.detail}</p>
            <Button
              className="mt-3 w-full focus-visible:outline-teal-300"
              onClick={() => onNavigate(nextAction.target)}
            >
              {nextAction.label} <ArrowRight size={16} strokeWidth={1.75} aria-hidden="true" />
            </Button>
          </div>
        </div>
        <div className="mt-6">
          <WorkflowStepper labels={approvalSteps} current={phase} complete={Boolean(finalDecision)} dark />
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <section aria-labelledby="progres-penilai" className="rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 id="progres-penilai" className="text-lg font-semibold text-navy-950">Progres Panel Penilai</h2>
              <p className="mt-1 text-sm text-slate-600">Konsensus Borda aktif setelah ketiga penilai mengunci nilai TOPSIS.</p>
            </div>
            <Badge tone={allLocked ? 'active' : 'warning'}>{lockedCount} / {evaluators.length} terkunci</Badge>
          </div>

          <ul className="mt-4 divide-y divide-slate-200 border-y border-slate-200">
            {evaluators.map(({ id, name }) => {
              const session = sessions[id]
              const locked = session.status === 'terkunci'
              const weightsValid = weightValidation[id].valid
              const isSelf = id === evaluator.id
              return (
                <li key={id} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-navy-950">
                      {name}
                      {isSelf && <span className="ml-2 text-xs font-medium text-teal-800">(Anda)</span>}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      {locked && session.submittedAt
                        ? `Terkunci pada ${formatWIB(session.submittedAt)}`
                        : weightsValid
                          ? 'Bobot 100% valid · menunggu penguncian matriks'
                          : 'Bobot kriteria belum tepat 100%'}
                    </p>
                  </div>
                  <Badge tone={locked ? 'active' : 'warning'}>{locked ? 'Terkunci' : 'Draf'}</Badge>
                </li>
              )
            })}
          </ul>

          {borda && borda.pendingTie.length > 0 && (
            <div role="status" className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-orange-300 bg-orange-50 px-4 py-3 text-sm text-orange-950">
              <div className="flex items-start gap-2.5">
                <AlertTriangle size={17} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden="true" />
                <p>Seri batas kuota terdeteksi pada kandidat <strong>{borda.pendingTie.join(', ')}</strong>.</p>
              </div>
              <Button variant="secondary" className="min-h-9 px-3 py-1.5 text-xs" onClick={() => onNavigate('borda')}>
                Tinjau Konsensus
              </Button>
            </div>
          )}
        </section>

        <section aria-labelledby="ringkasan-data" className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 sm:p-6">
          <div>
            <h2 id="ringkasan-data" className="text-lg font-semibold text-navy-950">Ringkasan Periode</h2>
            <p className="mt-1 text-sm text-slate-600">Cakupan data aktif dan akses cepat modul evaluasi.</p>
          </div>

          <dl className="grid grid-cols-3 divide-x divide-slate-200 rounded-lg border border-slate-200 bg-slate-50">
            <div className="p-3">
              <dt className="text-xs font-medium text-slate-600">Kandidat</dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums text-navy-950">{alternatives.length}</dd>
            </div>
            <div className="p-3">
              <dt className="text-xs font-medium text-slate-600">Kriteria</dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums text-navy-950">{criteria.length}</dd>
            </div>
            <div className="p-3">
              <dt className="text-xs font-medium text-slate-600">Kuota</dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums text-navy-950">{quota}</dd>
            </div>
          </dl>

          <nav aria-label="Akses cepat evaluasi">
            <ul className="divide-y divide-slate-200 border-t border-slate-200">
              {quickRoutes.map((id) => {
                const { title, icon: Icon } = pages[id]
                return (
                  <li key={id}>
                    <button
                      type="button"
                      onClick={() => onNavigate(id)}
                      className="flex min-h-11 w-full items-center gap-3 px-1 py-2.5 text-left text-sm font-medium text-slate-800 transition-colors hover:text-teal-800 motion-reduce:transition-none"
                    >
                      <Icon size={17} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-slate-500" />
                      <span>{title}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </nav>
        </section>
      </div>
    </div>
  )
}
