import { ArrowRight, Bell, CircleUserRound, Menu, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { evaluators } from '../../data/evaluators'
import { cn } from '../../lib/cn'
import { coordinator } from '../../lib/selectionWorkflow'
import type { PageId } from '../../pages'
import { useGDSS } from '../../state/GDSSContext'
import { useSelection } from '../../state/SelectionContext'
import type { EvaluatorId } from '../../types'
import { Badge } from '../ui/Badge'
import { Button } from '../ui/Button'
import { Modal } from '../ui/Modal'

interface HeaderProps {
  evaluatorId: EvaluatorId
  menuOpen: boolean
  onOpenMenu: () => void
  onOpenProfile: () => void
  onNavigate: (page: Exclude<PageId, 'logout'>) => void
}

interface StatusItem {
  id: string
  title: string
  detail: string
  tone: 'active' | 'warning' | 'info'
  actionLabel?: string
  target?: Exclude<PageId, 'logout'>
}

export function Header({ evaluatorId, menuOpen, onOpenMenu, onOpenProfile, onNavigate }: HeaderProps) {
  const { dataset, sessions, weightValidation, allLocked, borda, refreshing, refreshState } = useGDSS()
  const { activePeriod, consensus, finalDecision } = useSelection()
  const [notificationsOpen, setNotificationsOpen] = useState(false)

  const lockedCount = evaluators.filter(({ id }) => sessions[id].status === 'terkunci').length
  const ownLocked = sessions[evaluatorId].status === 'terkunci'
  const ownWeightsValid = weightValidation[evaluatorId].valid
  const isCoordinator = evaluatorId === coordinator

  const items: StatusItem[] = []
  if (!dataset.alternatives.length) {
    items.push({
      id: 'no-candidates',
      title: 'Belum ada calon mahasiswa',
      detail: 'Tambahkan kandidat agar matriks penilaian dapat diisi.',
      tone: 'warning',
      actionLabel: 'Buka Data Mahasiswa',
      target: 'data-mahasiswa',
    })
  }
  if (!ownWeightsValid) {
    items.push({
      id: 'invalid-weights',
      title: 'Bobot kriteria belum tepat 100%',
      detail: 'Sesuaikan distribusi bobot sebelum mengunci sesi Anda.',
      tone: 'warning',
      actionLabel: 'Atur Bobot',
      target: 'bobot',
    })
  }
  if (!ownLocked && dataset.alternatives.length > 0) {
    items.push({
      id: 'draft-session',
      title: 'Sesi penilaian Anda masih berstatus draf',
      detail: 'Periksa matriks nilai dan kunci penilaian apabila sudah sesuai.',
      tone: 'warning',
      actionLabel: 'Buka Form Penilaian',
      target: 'penilaian',
    })
  }
  items.push({
    id: 'panel-progress',
    title: `Progres panel penilai: ${lockedCount} / ${evaluators.length} terkunci`,
    detail: allLocked ? 'Seluruh penilai telah mengunci nilai TOPSIS.' : 'Menunggu penyelesaian sesi penilai yang tersisa.',
    tone: allLocked ? 'active' : 'info',
  })
  if (borda && borda.pendingTie.length > 0) {
    items.push({
      id: 'quota-tie',
      title: `Seri pada batas kuota (${borda.pendingTie.join(', ')})`,
      detail: 'Tinjau kuota atau hasil peringkat sebelum pengesahan.',
      tone: 'warning',
      actionLabel: 'Lihat Konsensus Borda',
      target: 'borda',
    })
  }
  if (allLocked && !consensus) {
    items.push({
      id: 'consensus-ready',
      title: isCoordinator ? 'Konsensus Borda siap dijalankan' : 'Menunggu eksekusi konsensus Borda',
      detail: isCoordinator
        ? 'Ketiga sesi sudah terkunci. Jalankan konsensus untuk mengunci peringkat kelompok.'
        : 'Bagian Kemahasiswaan dapat menjalankan konsensus Borda.',
      tone: 'info',
      actionLabel: isCoordinator ? 'Buka Pengesahan' : undefined,
      target: isCoordinator ? 'pengesahan' : undefined,
    })
  }
  if (consensus && !finalDecision) {
    items.push({
      id: 'finalize-ready',
      title: isCoordinator ? 'Hasil konsensus siap disahkan' : 'Menunggu pengesahan akhir',
      detail: isCoordinator
        ? 'Terbitkan berita acara dan kunci periode seleksi.'
        : 'Bagian Kemahasiswaan akan mengesahkan keputusan akhir.',
      tone: 'info',
      actionLabel: isCoordinator ? 'Sahkan Hasil' : undefined,
      target: isCoordinator ? 'pengesahan' : undefined,
    })
  }
  if (finalDecision) {
    items.push({
      id: 'ratified',
      title: 'Hasil seleksi telah disahkan',
      detail: `Berita acara ${finalDecision.payload.number} tersedia untuk diunduh.`,
      tone: 'active',
      actionLabel: 'Buka Berita Acara',
      target: 'laporan',
    })
  }

  const attentionCount = items.filter((item) => item.tone === 'warning').length

  function openTarget(target: Exclude<PageId, 'logout'>) {
    setNotificationsOpen(false)
    onNavigate(target)
  }

  return (
    <header className="border-b border-slate-200 bg-white px-3 py-2 sm:px-6">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 sm:gap-3">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <Button
            variant="ghost"
            className="size-11 shrink-0 p-0 lg:hidden"
            aria-label="Buka navigasi"
            aria-haspopup="dialog"
            aria-controls="mobile-navigation"
            aria-expanded={menuOpen}
            onClick={onOpenMenu}
          >
            <Menu size={21} aria-hidden="true" />
          </Button>
          <p className="min-w-0 truncate text-xs text-slate-700 sm:text-sm">
            <span className="font-semibold text-navy-950">Periode Aktif:</span>{' '}
            <span>{activePeriod ? activePeriod.name : '-'}</span>
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end sm:flex-row sm:items-center sm:gap-2">
          <div className="flex items-center gap-0.5 sm:gap-2">
            <Button
              variant="ghost"
              className="min-h-11 px-2.5 text-xs sm:text-sm"
              aria-label="Muat ulang data dari server"
              disabled={refreshing}
              onClick={() => void refreshState()}
            >
              <RefreshCw size={17} aria-hidden="true" className={cn(refreshing && 'animate-spin motion-reduce:animate-none')} />
              <span className="hidden sm:inline">{refreshing ? 'Menyinkronkan...' : 'Muat Ulang'}</span>
            </Button>
            <Button
              variant="ghost"
              className="relative size-11 p-0"
              aria-label={attentionCount ? `Status tugas (${attentionCount} perlu tindakan)` : 'Status tugas GDSS'}
              aria-haspopup="dialog"
              onClick={() => setNotificationsOpen(true)}
            >
              <Bell size={19} aria-hidden="true" />
              {attentionCount > 0 && (
                <span className="absolute right-1.5 top-1.5 grid min-w-4 place-items-center rounded-full bg-orange-700 px-1 text-[10px] font-bold leading-4 text-white">
                  {attentionCount}
                </span>
              )}
            </Button>
            <Button variant="ghost" className="size-11 p-0" aria-label="Profil penilai" onClick={onOpenProfile}>
              <CircleUserRound size={22} aria-hidden="true" />
            </Button>
          </div>
          <p className="max-w-[7rem] text-right text-xs font-medium text-slate-700 sm:max-w-none sm:text-sm">
            <span className="sr-only sm:not-sr-only">Akun aktif: </span>
            {evaluators.find(({ id }) => id === evaluatorId)?.name}
          </p>
        </div>
      </div>
      <Modal open={notificationsOpen} onClose={() => setNotificationsOpen(false)} title="Status Alur & Tugas GDSS">
        <ul className="space-y-3">
          {items.map((item) => (
            <li key={item.id} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold text-navy-950">{item.title}</p>
                <Badge tone={item.tone}>{item.tone === 'warning' ? 'Perlu Tindakan' : item.tone === 'active' ? 'Selesai' : 'Info'}</Badge>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-700">{item.detail}</p>
              {item.target && item.actionLabel && (
                <div className="mt-2">
                  <Button variant="secondary" className="min-h-9 px-3 py-1.5 text-xs" onClick={() => openTarget(item.target!)}>
                    {item.actionLabel} <ArrowRight size={14} aria-hidden="true" />
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
      </Modal>
    </header>
  )
}
