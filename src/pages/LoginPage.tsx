import { ArrowRight, Eye, EyeOff, GraduationCap, LockKeyhole, Mail, ShieldCheck, UsersRound } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { BrandMark } from '../components/ui/BrandMark'
import { Button } from '../components/ui/Button'
import { fieldStyle } from '../components/ui/EvaluationUi'
import { Modal } from '../components/ui/Modal'
import { useSelection } from '../state/SelectionContext'
import type { EvaluatorId } from '../types'

const roleCards = [
  { title: 'Kemahasiswaan', description: 'Verifikasi & prestasi', icon: GraduationCap },
  { title: 'Dosen Wali', description: 'Rekomendasi akademik', icon: UsersRound },
  { title: 'Pengelola Beasiswa', description: 'Kelayakan & berkas', icon: ShieldCheck },
]

const quickAccounts = [
  { id: 'kemahasiswaan' as const, label: 'Kemahasiswaan', email: 'kemahasiswaan@gmail.com' },
  { id: 'dosen-wali' as const, label: 'Dosen Wali', email: 'dosenwali@gmail.com' },
  { id: 'pengelola-beasiswa' as const, label: 'Pengelola Beasiswa', email: 'pengelola@gmail.com' },
]

export function LoginPage({ onLogin }: {
  onLogin: (id: EvaluatorId) => void
}) {
  const { authenticate } = useSelection()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(false)
  const [visible, setVisible] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [recoveryOpen, setRecoveryOpen] = useState(false)

  function fillAccount(accountEmail: string) {
    setEmail(accountEmail)
    setPassword('gdss2026')
    setError('')
  }

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError('')
    try {
      const id = await authenticate(email, password, remember)
      onLogin(id)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Login gagal. Periksa email dan kata sandi Anda.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main id="konten-utama" className="grid min-h-dvh items-center px-4 py-8 sm:p-8">
      <div className="mx-auto grid w-full max-w-6xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm lg:grid-cols-2">
        <section className="flex flex-col justify-between gap-8 bg-navy-950 p-6 text-white sm:p-9 lg:p-12" aria-label="Tentang ScholarDecision">
          <div>
            <div className="flex items-center gap-3">
              <span className="grid size-12 place-items-center rounded-xl bg-teal-100 text-teal-900"><BrandMark size={26} /></span>
              <div>
                <p className="text-2xl font-semibold leading-tight tracking-tight">ScholarDecision</p>
                <p className="mt-0.5 text-xs font-medium text-teal-200">GDSS TOPSIS &amp; Borda</p>
              </div>
            </div>
            <p className="mt-5 max-w-sm text-sm leading-relaxed text-slate-200">Sistem pendukung keputusan kelompok untuk seleksi beasiswa dengan TOPSIS dan Borda.</p>
          </div>
          <div className="grid gap-4 rounded-xl border border-slate-600 bg-[#071a31] p-4 sm:grid-cols-[5rem_minmax(0,1fr)]">
            <div aria-hidden="true" className="flex h-16 items-end justify-center gap-1.5 self-center">
              {[24, 36, 49, 63].map((height, index) => <span key={height} className={'w-3 rounded-t ' + (index === 3 ? 'bg-teal-200' : 'bg-teal-600')} style={{ height }} />)}
            </div>
            <div>
              <p className="font-semibold">Analisis Konsensus Kelompok</p>
              <p className="mt-1 text-sm leading-relaxed text-slate-200">Gabungkan peringkat individual menjadi rekomendasi kelompok yang dapat diperiksa.</p>
            </div>
          </div>
          <div>
            <h2 className="mb-2 text-sm font-semibold text-slate-200">Tiga Peran Penilai</h2>
            <ul className="grid gap-2 sm:grid-cols-3">
              {roleCards.map(({ title, description, icon: Icon }) => (
                <li key={title} className="rounded-lg bg-navy-900 p-3">
                  <Icon size={18} strokeWidth={1.75} className="text-teal-200" aria-hidden="true" />
                  <p className="mt-2 text-sm font-semibold">{title}</p>
                  <p className="mt-1 text-xs text-slate-200">{description}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="p-6 sm:p-9 lg:p-12">
          <p className="text-sm font-semibold text-teal-800">Portal Akademik</p>
          <h1 id="page-title" tabIndex={-1} className="mt-3 text-3xl font-semibold tracking-tight text-navy-950">Masuk ke Akun Anda</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-700">Masukkan email dan kata sandi akun penilai untuk membuka ruang kerja evaluasi.</p>
          <form className="mt-6 space-y-4" onSubmit={login}>
            <label className="block text-sm font-medium">Email Institusi
              <span className="relative mt-1 block">
                <Mail aria-hidden="true" size={17} className="pointer-events-none absolute left-3 top-3.5 text-slate-600" />
                <input type="email" required autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} className={fieldStyle + ' pl-10'} placeholder="email@example.com" />
              </span>
            </label>
            <div>
              <label htmlFor="portal-password" className="text-sm font-medium">Kata Sandi</label>
              <div className="relative mt-1">
                <LockKeyhole aria-hidden="true" size={17} className="pointer-events-none absolute left-3 top-3.5 text-slate-600" />
                <input id="portal-password" type={visible ? 'text' : 'password'} required autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} className={fieldStyle + ' pl-10 pr-12'} />
                <Button variant="ghost" className="absolute inset-y-0 right-0 w-11 px-0" aria-label={visible ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'} onClick={() => setVisible(!visible)}>
                  {visible ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
                </Button>
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1">
              <label className="flex min-h-11 items-center gap-2 text-sm"><input className="size-4 accent-teal-700" type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} /> Ingat saya</label>
              <Button variant="ghost" className="px-2 text-teal-900" onClick={() => setRecoveryOpen(true)} aria-haspopup="dialog">Lupa kata sandi?</Button>
            </div>
            {error && <p role="alert" className="text-sm text-orange-900">{error}</p>}
            <Button type="submit" disabled={busy} className="w-full bg-navy-950 hover:bg-navy-900">
              {busy ? 'Memeriksa...' : 'Masuk'} <ArrowRight size={17} aria-hidden="true" />
            </Button>
          </form>
          <div className="mt-6 border-t border-slate-200 pt-5">
            <p className="text-xs font-semibold text-slate-600">Isi cepat akun penilai</p>
            <div className="mt-2.5 grid gap-2 sm:grid-cols-3">
              {quickAccounts.map(({ id, label, email: accountEmail }) => {
                const selected = email === accountEmail
                return (
                  <Button
                    key={id}
                    variant="secondary"
                    disabled={busy}
                    aria-pressed={selected}
                    onClick={() => fillAccount(accountEmail)}
                    className={
                      'px-3 py-2 text-xs font-semibold text-navy-950 hover:border-teal-700 hover:bg-teal-50 ' +
                      (selected ? 'border-teal-700 bg-teal-50' : 'border-slate-300')
                    }
                  >
                    {label}
                  </Button>
                )
              })}
            </div>
          </div>
        </section>
      </div>

      <Modal open={recoveryOpen} title="Bantuan Kata Sandi" onClose={() => setRecoveryOpen(false)}>
        <p className="text-sm leading-relaxed text-slate-700">
          Hubungi administrator Biro Kemahasiswaan atau pengelola server untuk mengatur ulang kata sandi akun penilai pada basis data.
        </p>
        <div className="mt-4 flex justify-end">
          <Button variant="secondary" onClick={() => setRecoveryOpen(false)}>Tutup</Button>
        </div>
      </Modal>
    </main>
  )
}
