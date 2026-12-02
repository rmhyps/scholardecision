import { CalendarDays, CheckCircle2, ClipboardCheck, Plus, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { EvaluationHeading, EvaluationPanel, fieldStyle } from '../components/ui/EvaluationUi'
import { MetricCard } from '../components/ui/MetricCard'
import { Modal } from '../components/ui/Modal'
import { Table } from '../components/ui/Table'
import { WorkflowStepper } from '../components/ui/WorkflowStepper'
import { evaluators } from '../data/evaluators'
import { approvalSteps, coordinator } from '../lib/selectionWorkflow'
import type { PeriodDraft } from '../lib/selectionWorkflow'
import { useGDSS } from '../state/GDSSContext'
import { useSelection } from '../state/SelectionContext'
import type { Evaluator } from '../types'

const periodSteps = ['Pendaftaran', 'Penilaian TOPSIS', 'Konsensus Borda', 'Pengesahan SK']
const emptyDraft = { code: '', name: '', startsOn: '', endsOn: '', quota: 2 }
const dateFormat = new Intl.DateTimeFormat('id-ID', { timeZone: 'UTC', dateStyle: 'medium' })

function dateLabel(value: string) {
  if (!value) return '-'
  return dateFormat.format(new Date(value + 'T00:00:00Z'))
}

export function PeriodsPage({ evaluator, onReset }: { evaluator: Evaluator; onReset?: () => void }) {
  const { quota, dataset, sessions } = useGDSS()
  const { activePeriod, periods, phase, addDraft, resetSystem, busy } = useSelection()
  const [draft, setDraft] = useState<PeriodDraft>(emptyDraft)
  const [reviewing, setReviewing] = useState(false)
  const [resetConfirm, setResetConfirm] = useState(false)
  const [resetError, setResetError] = useState('')
  const [resetNotice, setResetNotice] = useState('')
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const canManage = evaluator.id === coordinator
  const finished = evaluators.filter(({ id }) => sessions[id].status === 'terkunci').length

  async function confirmReset() {
    if (!canManage || busy) return
    setResetError('')
    setResetNotice('')
    setNotice('')
    try {
      await resetSystem()
      onReset?.()
      setDraft(emptyDraft)
      setReviewing(false)
      setResetConfirm(false)
      setResetNotice('Seluruh data periode dan penilaian telah dikembalikan ke kondisi awal.')
    } catch (cause) {
      setResetError(cause instanceof Error ? cause.message : 'Reset data gagal dijalankan.')
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setError('')
    setNotice('')
    if (!reviewing) {
      if (draft.startsOn > draft.endsOn) {
        setError('Tanggal selesai perlu sama dengan atau sesudah tanggal mulai.')
        return
      }
      setReviewing(true)
      return
    }
    try {
      await addDraft(draft)
      setNotice('Draf periode ' + draft.code.trim().toUpperCase() + ' telah disimpan ke basis data.')
      setDraft(emptyDraft)
      setReviewing(false)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Draf gagal disimpan.')
      setReviewing(false)
    }
  }

  return (
    <div className="space-y-5">
      <EvaluationHeading title="Manajemen Periode Seleksi Beasiswa" description={canManage ? 'Pantau siklus penilaian aktif dan siapkan draf periode berikutnya.' : 'Pantau siklus penilaian aktif dan riwayat periode.'}>
        {canManage && (
          <Button variant="secondary" disabled={busy} aria-haspopup="dialog" onClick={() => { setResetError(''); setResetConfirm(true) }}>
            <RotateCcw size={16} aria-hidden="true" /> Reset Data Awal
          </Button>
        )}
      </EvaluationHeading>
      {resetNotice && (
        <p role="status" className="rounded-lg border border-teal-200 bg-teal-50 px-4 py-3 text-sm font-medium text-teal-900">
          {resetNotice}
        </p>
      )}
      <section className="space-y-4 rounded-xl bg-navy-950 p-5 text-white sm:p-6" aria-label="Periode berjalan aktif">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <Badge tone="active">Periode Berjalan Aktif · {activePeriod?.code ?? '-'}</Badge>
            <h2 className="mt-2 text-xl font-semibold">{activePeriod?.name ?? '-'}</h2>
            <p className="mt-2 text-sm text-slate-200">
              {dateLabel(activePeriod?.startsOn ?? '')} - {dateLabel(activePeriod?.endsOn ?? '')} · Kuota {quota} mahasiswa
            </p>
          </div>
          <div className="rounded-lg bg-navy-800 p-3 text-sm">
            <p className="text-slate-200">Status Evaluasi GDSS</p>
            <p className="mt-1 font-semibold text-teal-200">{approvalSteps[phase]}</p>
          </div>
        </div>
        <WorkflowStepper labels={periodSteps} current={Math.min(phase + 1, 3)} complete={phase === 3} dark />
      </section>
      <dl className="grid gap-3 sm:grid-cols-3">
        <MetricCard label="Total Periode Tercatat" value={periods.length} icon={CalendarDays} />
        <MetricCard label="Penilai Selesai" value={finished + ' / 3'} icon={ClipboardCheck} />
        <MetricCard label="Kriteria Penilaian Aktif" value={dataset.criteria.length} icon={CheckCircle2} />
      </dl>

      <div className={canManage ? 'grid gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(17rem,1fr)] xl:items-start' : undefined}>
        <EvaluationPanel title="Daftar Siklus Periode" description="Data periode seleksi yang tercatat pada basis data.">
          {periods.length > 0 ? (
            <Table caption="Daftar periode seleksi" className="min-w-[34rem]">
              <thead><tr>{['Kode', 'Nama Periode', 'Kuota', 'Rentang Waktu', 'Status'].map((label) => <th key={label} scope="col">{label}</th>)}</tr></thead>
              <tbody>
                {periods.map((row) => (
                  <tr key={row.code} className={row.status === 'Aktif' ? 'bg-teal-50' : 'even:bg-slate-50'}>
                    <th scope="row" className="whitespace-nowrap">{row.code}</th>
                    <td className="min-w-32">{row.name}</td><td>{row.quota}</td>
                    <td className="min-w-28">{dateLabel(row.startsOn)} - {dateLabel(row.endsOn)}</td>
                    <td><Badge tone={row.status === 'Aktif' ? 'active' : row.status === 'Draf' ? 'warning' : 'info'}>{row.status}</Badge></td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : (
            <div role="status" className="rounded-lg border border-slate-200 bg-slate-50 p-6 text-center">
              <p className="font-semibold text-navy-950">Belum ada siklus periode tercatat</p>
              <p className="mt-1 text-sm text-slate-600">
                {canManage
                  ? 'Gunakan formulir Tambah Periode Baru untuk menyiapkan siklus seleksi berikutnya.'
                  : 'Menunggu Bagian Kemahasiswaan menambahkan periode seleksi baru.'}
              </p>
            </div>
          )}
        </EvaluationPanel>

        {canManage && (
          <EvaluationPanel title="Tambah Periode Baru" description={reviewing ? 'Tinjau rincian draf.' : 'Buat draf siklus untuk periode berikutnya.'} action={<Badge tone="info">Langkah {reviewing ? 2 : 1} / 2</Badge>}>
            <form className="space-y-3" onSubmit={(e) => void submit(e)}>
              {reviewing ? (
                <dl className="space-y-1 rounded-lg bg-blue-50 p-3 text-sm">
                  <dt className="font-semibold">{draft.code.toUpperCase()}</dt><dd>{draft.name}</dd>
                  <dd>{dateLabel(draft.startsOn)} - {dateLabel(draft.endsOn)}</dd><dd>Kuota {draft.quota} mahasiswa</dd>
                </dl>
              ) : (
                <>
                  <label className="grid gap-1 text-sm font-medium">Kode Periode<input className={fieldStyle} value={draft.code} placeholder="PRD-2026-2" required pattern="[A-Za-z0-9\-]{3,24}" onChange={(event) => setDraft({ ...draft, code: event.target.value })} /></label>
                  <label className="grid gap-1 text-sm font-medium">Nama Periode<input className={fieldStyle} value={draft.name} required maxLength={110} onChange={(event) => setDraft({ ...draft, name: event.target.value })} /></label>
                  <label className="grid gap-1 text-sm font-medium">Kuota Penerima<input className={fieldStyle} type="number" min={1} max={Math.max(1, dataset.alternatives.length)} required value={Number.isNaN(draft.quota) ? '' : draft.quota} onChange={(event) => setDraft({ ...draft, quota: event.target.valueAsNumber })} /></label>
                  <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
                    <label className="grid min-w-0 gap-1 text-sm font-medium">Tanggal Mulai<input className={fieldStyle} type="date" required value={draft.startsOn} onChange={(event) => setDraft({ ...draft, startsOn: event.target.value })} /></label>
                    <label className="grid min-w-0 gap-1 text-sm font-medium">Tanggal Selesai<input className={fieldStyle} type="date" required min={draft.startsOn || undefined} value={draft.endsOn} onChange={(event) => setDraft({ ...draft, endsOn: event.target.value })} /></label>
                  </div>
                </>
              )}
              {error && <p role="alert" className="text-sm text-orange-900">{error}</p>}
              {notice && <p role="status" className="text-sm text-teal-900">{notice}</p>}
              <div className="flex flex-wrap justify-end gap-2">
                {reviewing && <Button variant="secondary" disabled={busy} onClick={() => setReviewing(false)}>Kembali</Button>}
                <Button type="submit" disabled={busy}><Plus size={16} aria-hidden="true" /> {busy ? 'Menyimpan...' : reviewing ? 'Simpan Draf Periode' : 'Lanjut Tinjau'}</Button>
              </div>
            </form>
          </EvaluationPanel>
        )}
      </div>

      <Modal open={canManage && resetConfirm} title="Konfirmasi Reset Data Awal" onClose={() => { if (!busy) setResetConfirm(false) }}>
        <p className="text-sm leading-relaxed text-slate-700">
          Seluruh perubahan kandidat, bobot, nilai penilaian, kuota, konsensus, pengesahan, serta riwayat audit akan dikembalikan ke data awal (periode PRD-2025-1, 20 kandidat, 3 sesi penilai berstatus draf).
        </p>
        {resetError && <p role="alert" className="mt-2 text-sm font-medium text-orange-900">{resetError}</p>}
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button variant="secondary" disabled={busy} onClick={() => setResetConfirm(false)}>Batal</Button>
          <Button disabled={busy} onClick={() => void confirmReset()}>
            <RotateCcw size={16} aria-hidden="true" /> {busy ? 'Mereset...' : 'Ya, Reset Data'}
          </Button>
        </div>
      </Modal>
    </div>
  )
}
