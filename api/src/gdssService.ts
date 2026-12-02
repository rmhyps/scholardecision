import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import type mysql from 'mysql2/promise'
import type { ResultSetHeader, RowDataPacket } from 'mysql2/promise'
import { appendAudit, mapAuditRows } from './audit.js'
import type { AuditDbRow } from './audit.js'
import { comparePassword, hashPassword, signAuthToken } from './auth.js'
import { pool, withTransaction } from './db.js'
import { calculateBorda, calculateTOPSIS, checkWeights, kendallW } from './gdssMath.js'
import {
  criterionIds,
  dbRoleToEvaluator,
  evaluatorIds,
  evaluatorToDbRole,
} from './types.js'
import type {
  AssessmentSession,
  BordaResult,
  Candidate,
  CompleteMatrix,
  CriterionDefinition,
  CriterionId,
  CriterionVector,
  DbRole,
  EvaluatorId,
  EvaluatorProfile,
  PeriodRecord,
  TOPSISResult,
} from './types.js'

export class ApiError extends Error {
  readonly status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

interface UserRow extends RowDataPacket {
  id: number
  nama: string
  gelar: string
  email: string
  password_hash: string
  peran: DbRole
  employee_id: string
  unit: string
  telepon: string
  foto: string | null
  last_login_at: Date | string | null
}

interface PeriodRow extends RowDataPacket {
  id: number
  kode: string
  nama: string
  tanggal_mulai: Date | string | null
  tanggal_selesai: Date | string | null
  kuota: number
  status: 'draft' | 'penilaian' | 'siap_konsensus' | 'final' | 'selesai'
  konsensus_at: Date | string | null
  disahkan_oleh: number | null
  disahkan_at: Date | string | null
  nomor_berita_acara: string | null
  payload_pengesahan: string | object | null
  hash_pengesahan: string | null
  signatures_pengesahan: string | object | null
}

interface CriterionRow extends RowDataPacket {
  id: number
  kode: CriterionId
  nama: string
  atribut: 'benefit' | 'cost'
  satuan: string
  nilai_min: number
  nilai_max: number | null
  deskripsi: string
}

interface AlternativeRow extends RowDataPacket {
  id: number
  periode_id: number
  kode: string
  nama: string
  nim: string
  prodi: string
  terverifikasi: number
  ipk: number
  penghasilan_orang_tua: number
  jumlah_tanggungan: number
  skor_prestasi: number
  semester: number
}

interface SessionRow extends RowDataPacket {
  id: number
  periode_id: number
  user_id: number
  peran: DbRole
  status: 'draft' | 'submitted'
  submitted_at: Date | string | null
}

interface WeightRow extends RowDataPacket {
  sesi_id: number
  kode: CriterionId
  bobot_persen: number
}

interface ScoreRow extends RowDataPacket {
  sesi_id: number
  alternatif_kode: string
  kriteria_kode: CriterionId
  nilai: number
}

const coordinator: EvaluatorId = 'kemahasiswaan'

function toIso(value: Date | string | null | undefined): string | null {
  if (!value) return null
  if (value instanceof Date) return value.toISOString()
  const parsed = new Date(value.includes('T') ? value : value.replace(' ', 'T') + 'Z')
  return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toISOString()
}

function toDateOnly(value: Date | string | null | undefined): string {
  if (!value) return ''
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  return String(value).slice(0, 10)
}

function parseJsonColumn<T>(raw: string | object | null): T | null {
  if (!raw) return null
  if (typeof raw === 'string') return JSON.parse(raw) as T
  return raw as T
}

function mapPeriodStatus(status: PeriodRow['status']): PeriodRecord['status'] {
  if (status === 'selesai') return 'Selesai'
  if (status === 'draft') return 'Draf'
  return 'Aktif'
}

function matchesScorePrecision(id: CriterionId, score: number) {
  return id === 'C1'
    ? Math.abs(score * 100 - Math.round(score * 100)) < 1e-7
    : Number.isInteger(score)
}

async function getActivePeriodRow(conn: mysql.PoolConnection, forUpdate = false): Promise<PeriodRow> {
  const lock = forUpdate ? ' FOR UPDATE' : ''
  const [rows] = await conn.query<PeriodRow[]>(
    `SELECT * FROM periode_seleksi
     WHERE status <> 'selesai'
     ORDER BY CASE WHEN status IN ('penilaian','siap_konsensus','final') THEN 0 ELSE 1 END, id ASC
     LIMIT 1${lock}`,
  )
  if (!rows[0]) throw new ApiError(404, 'Periode seleksi aktif belum tersedia.')
  return rows[0]
}

async function loadStateInternal(conn: mysql.PoolConnection) {
  const activeRow = await getActivePeriodRow(conn)
  const [periodRows] = await conn.query<PeriodRow[]>(
    'SELECT * FROM periode_seleksi ORDER BY id ASC',
  )
  const [userRows] = await conn.query<UserRow[]>(
    'SELECT id, nama, gelar, email, peran, employee_id, unit, telepon, foto, last_login_at FROM users ORDER BY id ASC',
  )
  const [criterionRows] = await conn.query<CriterionRow[]>(
    'SELECT id, kode, nama, atribut, satuan, nilai_min, nilai_max, deskripsi FROM kriteria ORDER BY id ASC',
  )
  const [alternativeRows] = await conn.query<AlternativeRow[]>(
    'SELECT * FROM alternatif WHERE periode_id = ? ORDER BY id ASC',
    [activeRow.id],
  )
  const [sessionRows] = await conn.query<SessionRow[]>(
    `SELECT s.id, s.periode_id, s.user_id, u.peran, s.status, s.submitted_at
     FROM sesi_penilaian s
     JOIN users u ON u.id = s.user_id
     WHERE s.periode_id = ?
     ORDER BY s.id ASC`,
    [activeRow.id],
  )
  const [weightRows] = await conn.query<WeightRow[]>(
    `SELECT b.sesi_id, k.kode, b.bobot_persen
     FROM bobot_penilai b
     JOIN kriteria k ON k.id = b.kriteria_id
     JOIN sesi_penilaian s ON s.id = b.sesi_id
     WHERE s.periode_id = ?`,
    [activeRow.id],
  )
  const [scoreRows] = await conn.query<ScoreRow[]>(
    `SELECT n.sesi_id, a.kode AS alternatif_kode, k.kode AS kriteria_kode, n.nilai
     FROM nilai_penilaian n
     JOIN alternatif a ON a.id = n.alternatif_id
     JOIN kriteria k ON k.id = n.kriteria_id
     WHERE n.periode_id = ?`,
    [activeRow.id],
  )
  const [auditDbRows] = await conn.query<AuditDbRow[]>(
    'SELECT sequence_no, recorded_at, actor, category, action, detail, status, previous_hash, hash FROM audit_logs ORDER BY sequence_no ASC',
  )

  const criteria: CriterionDefinition[] = criterionRows.map((row) => ({
    id: row.kode,
    name: row.nama,
    direction: row.atribut,
    unit: row.satuan,
    min: Number(row.nilai_min),
    max: row.nilai_max === null ? 100000000 : Number(row.nilai_max),
    description: row.deskripsi,
  }))

  const alternatives: Candidate[] = alternativeRows.map((row) => ({
    id: row.kode,
    name: row.nama,
    nim: row.nim,
    program: row.prodi,
    verified: Boolean(row.terverifikasi),
    sourceId: row.id,
    periodId: row.periode_id,
    referenceScores: {
      C1: Number(row.ipk),
      C2: Number(row.penghasilan_orang_tua),
      C3: Number(row.jumlah_tanggungan),
      C4: Number(row.skor_prestasi),
      C5: Number(row.semester),
    },
  }))

  const profiles = {} as Record<EvaluatorId, EvaluatorProfile>
  const lastLogin: Partial<Record<EvaluatorId, string>> = {}
  for (const row of userRows) {
    const evalId = dbRoleToEvaluator[row.peran]
    profiles[evalId] = {
      id: evalId,
      name: row.nama,
      title: row.gelar ?? '',
      email: row.email,
      telephone: row.telepon ?? '',
      employeeId: row.employee_id ?? '',
      unit: row.unit ?? '',
      photo: row.foto ?? null,
    }
    const loginIso = toIso(row.last_login_at)
    if (loginIso) lastLogin[evalId] = loginIso
  }

  const weightsBySession = new Map<number, Record<CriterionId, number>>()
  for (const row of weightRows) {
    const vector = weightsBySession.get(row.sesi_id) ?? { C1: 0, C2: 0, C3: 0, C4: 0, C5: 0 }
    vector[row.kode] = Number(row.bobot_persen) / 100
    weightsBySession.set(row.sesi_id, vector)
  }

  const scoresBySession = new Map<number, Record<string, Record<CriterionId, number>>>()
  for (const row of scoreRows) {
    const matrix = scoresBySession.get(row.sesi_id) ?? {}
    const entry = matrix[row.alternatif_kode] ?? { C1: 0, C2: 0, C3: 0, C4: 0, C5: 0 }
    entry[row.kriteria_kode] = Number(row.nilai)
    matrix[row.alternatif_kode] = entry
    scoresBySession.set(row.sesi_id, matrix)
  }

  const sessions = {} as Record<EvaluatorId, AssessmentSession>
  for (const row of sessionRows) {
    const evalId = dbRoleToEvaluator[row.peran]
    sessions[evalId] = {
      status: row.status === 'submitted' ? 'terkunci' : 'draf',
      submittedAt: toIso(row.submitted_at),
      weights: weightsBySession.get(row.id) ?? { C1: 0, C2: 0, C3: 0, C4: 0, C5: 0 },
      scores: (scoresBySession.get(row.id) ?? {}) as CompleteMatrix,
    }
  }

  const weightValidation = Object.fromEntries(
    evaluatorIds.map((id) => [id, checkWeights(sessions[id].weights)]),
  ) as Record<EvaluatorId, ReturnType<typeof checkWeights>>

  const topsis = Object.fromEntries(
    evaluatorIds.map((id) => {
      if (!alternatives.length || !weightValidation[id].valid) return [id, null]
      return [
        id,
        calculateTOPSIS({
          evaluatorId: id,
          alternatives,
          criteria,
          weights: sessions[id].weights,
          scores: sessions[id].scores,
        }),
      ]
    }),
  ) as Record<EvaluatorId, TOPSISResult | null>

  const validTopsis = evaluatorIds.every((id) => topsis[id] !== null)
  const borda: BordaResult | null = validTopsis && activeRow.kuota >= 1 && activeRow.kuota <= alternatives.length
    ? calculateBorda(topsis as Record<EvaluatorId, TOPSISResult>, activeRow.kuota)
    : null

  const konsensusAt = toIso(activeRow.konsensus_at)
  const consensus = konsensusAt && borda ? { borda, ranAt: konsensusAt } : null

  const payload = parseJsonColumn<Record<string, unknown>>(activeRow.payload_pengesahan)
  const signatures = parseJsonColumn<Array<Record<string, unknown>>>(activeRow.signatures_pengesahan)
  const finalDecision = activeRow.status === 'final' && payload && activeRow.hash_pengesahan && signatures
    ? { payload, hash: activeRow.hash_pengesahan, signatures }
    : null

  const periods: PeriodRecord[] = periodRows.map((row) => ({
    id: row.id,
    code: row.kode,
    name: row.nama,
    startsOn: toDateOnly(row.tanggal_mulai),
    endsOn: toDateOnly(row.tanggal_selesai),
    quota: row.kuota,
    status: mapPeriodStatus(row.status),
  }))

  const activePeriod: PeriodRecord = {
    id: activeRow.id,
    code: activeRow.kode,
    name: activeRow.nama,
    startsOn: toDateOnly(activeRow.tanggal_mulai),
    endsOn: toDateOnly(activeRow.tanggal_selesai),
    quota: activeRow.kuota,
    status: mapPeriodStatus(activeRow.status),
  }

  const { records: audit, valid: auditValid } = mapAuditRows(auditDbRows)

  return {
    activePeriod,
    periods,
    profiles,
    lastLogin,
    criteria,
    alternatives,
    sessions,
    quota: activeRow.kuota,
    quotaLocked: activeRow.status === 'final',
    weightValidation,
    topsis,
    borda,
    allLocked: evaluatorIds.every((id) => sessions[id]?.status === 'terkunci'),
    consensus,
    finalDecision,
    audit,
    integrity: auditValid ? 'Terverifikasi' : 'Gagal',
  }
}

async function syncResultsTables(conn: mysql.PoolConnection, periodeId: number) {
  const [periodRows] = await conn.query<PeriodRow[]>('SELECT * FROM periode_seleksi WHERE id = ?', [periodeId])
  const period = periodRows[0]
  if (!period) return

  const [criterionRows] = await conn.query<CriterionRow[]>(
    'SELECT id, kode, nama, atribut, satuan, nilai_min, nilai_max, deskripsi FROM kriteria ORDER BY id ASC',
  )
  const criteria: CriterionDefinition[] = criterionRows.map((row) => ({
    id: row.kode,
    name: row.nama,
    direction: row.atribut,
    unit: row.satuan,
    min: Number(row.nilai_min),
    max: row.nilai_max === null ? 100000000 : Number(row.nilai_max),
    description: row.deskripsi,
  }))

  const [altRows] = await conn.query<AlternativeRow[]>(
    'SELECT * FROM alternatif WHERE periode_id = ? ORDER BY id ASC',
    [periodeId],
  )
  const altIdByCode = new Map(altRows.map((row) => [row.kode, row.id]))
  const alternatives = altRows.map((row) => ({ id: row.kode, name: row.nama }))

  const [sessionRows] = await conn.query<SessionRow[]>(
    `SELECT s.id, s.periode_id, s.user_id, u.peran, s.status, s.submitted_at
     FROM sesi_penilaian s
     JOIN users u ON u.id = s.user_id
     WHERE s.periode_id = ?`,
    [periodeId],
  )
  const [weightRows] = await conn.query<WeightRow[]>(
    `SELECT b.sesi_id, k.kode, b.bobot_persen
     FROM bobot_penilai b
     JOIN kriteria k ON k.id = b.kriteria_id
     JOIN sesi_penilaian s ON s.id = b.sesi_id
     WHERE s.periode_id = ?`,
    [periodeId],
  )
  const [scoreRows] = await conn.query<ScoreRow[]>(
    `SELECT n.sesi_id, a.kode AS alternatif_kode, k.kode AS kriteria_kode, n.nilai
     FROM nilai_penilaian n
     JOIN alternatif a ON a.id = n.alternatif_id
     JOIN kriteria k ON k.id = n.kriteria_id
     WHERE n.periode_id = ?`,
    [periodeId],
  )

  await conn.query('DELETE FROM hasil_topsis WHERE periode_id = ?', [periodeId])
  await conn.query('DELETE FROM hasil_borda WHERE periode_id = ?', [periodeId])

  if (!alternatives.length) return

  const weightsBySession = new Map<number, Record<CriterionId, number>>()
  for (const row of weightRows) {
    const vector = weightsBySession.get(row.sesi_id) ?? { C1: 0, C2: 0, C3: 0, C4: 0, C5: 0 }
    vector[row.kode] = Number(row.bobot_persen) / 100
    weightsBySession.set(row.sesi_id, vector)
  }

  const scoresBySession = new Map<number, Record<string, Record<CriterionId, number>>>()
  for (const row of scoreRows) {
    const matrix = scoresBySession.get(row.sesi_id) ?? {}
    const entry = matrix[row.alternatif_kode] ?? { C1: 0, C2: 0, C3: 0, C4: 0, C5: 0 }
    entry[row.kriteria_kode] = Number(row.nilai)
    matrix[row.alternatif_kode] = entry
    scoresBySession.set(row.sesi_id, matrix)
  }

  const topsisByEval = {} as Record<EvaluatorId, TOPSISResult | null>
  for (const session of sessionRows) {
    const evalId = dbRoleToEvaluator[session.peran]
    const weights = weightsBySession.get(session.id) ?? { C1: 0, C2: 0, C3: 0, C4: 0, C5: 0 }
    if (!checkWeights(weights).valid) {
      topsisByEval[evalId] = null
      continue
    }
    const result = calculateTOPSIS({
      evaluatorId: evalId,
      alternatives,
      criteria,
      weights,
      scores: scoresBySession.get(session.id) ?? {},
    })
    topsisByEval[evalId] = result
    for (const rankRow of result.rankings) {
      const altDbId = altIdByCode.get(rankRow.alternativeId)
      if (!altDbId) continue
      await conn.query(
        `INSERT INTO hasil_topsis (sesi_id, alternatif_id, periode_id, d_plus, d_minus, nilai_preferensi, peringkat)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          session.id,
          altDbId,
          periodeId,
          rankRow.distancePositive.toFixed(15),
          rankRow.distanceNegative.toFixed(15),
          rankRow.preference.toFixed(12),
          rankRow.rank.toFixed(4),
        ],
      )
    }
  }

  if (evaluatorIds.every((id) => topsisByEval[id] !== null) && period.kuota >= 1 && period.kuota <= alternatives.length) {
    const borda = calculateBorda(topsisByEval as Record<EvaluatorId, TOPSISResult>, period.kuota)
    const totalSum = borda.rankings.reduce((sum, item) => sum + item.totalPoints, 0)
    for (const rankRow of borda.rankings) {
      const altDbId = altIdByCode.get(rankRow.alternativeId)
      if (!altDbId) continue
      const normalizedBorda = totalSum > 0 ? rankRow.totalPoints / totalSum : 0
      await conn.query(
        `INSERT INTO hasil_borda (periode_id, alternatif_id, total_poin, nilai_borda, peringkat, terpilih)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [
          periodeId,
          altDbId,
          rankRow.totalPoints.toFixed(4),
          normalizedBorda.toFixed(12),
          rankRow.rank,
          rankRow.status === 'lolos' ? 1 : 0,
        ],
      )
    }
  }
}

export async function getFullState() {
  const conn = await pool.getConnection()
  try {
    return await loadStateInternal(conn)
  } finally {
    conn.release()
  }
}

export async function loginEvaluator(email: string, password: string, remember: boolean) {
  const normalized = email.trim().toLowerCase()
  if (!normalized || !password) throw new ApiError(400, 'Email dan kata sandi wajib diisi.')

  return withTransaction(async (conn) => {
    const [rows] = await conn.query<UserRow[]>(
      'SELECT * FROM users WHERE LOWER(email) = ? LIMIT 1',
      [normalized],
    )
    const user = rows[0]
    if (!user || !(await comparePassword(password, user.password_hash))) {
      throw new ApiError(401, 'Email atau kata sandi tidak cocok.')
    }
    const evaluatorId = dbRoleToEvaluator[user.peran]
    await conn.query('UPDATE users SET last_login_at = NOW() WHERE id = ?', [user.id])
    const period = await getActivePeriodRow(conn)
    await appendAudit(conn, period.id, {
      actor: evaluatorId,
      category: 'akses',
      action: 'Masuk portal akademik',
      detail: `Sesi ${user.email} berhasil dibuka.`,
      status: 'Tervalidasi',
    })
    const token = signAuthToken({ userId: user.id, evaluatorId }, remember)
    const state = await loadStateInternal(conn)
    return { token, evaluatorId, state }
  })
}

export async function logoutEvaluator(evaluatorId: EvaluatorId) {
  return withTransaction(async (conn) => {
    const period = await getActivePeriodRow(conn)
    await appendAudit(conn, period.id, {
      actor: evaluatorId,
      category: 'akses',
      action: 'Keluar portal akademik',
      detail: 'Sesi pengguna ditutup.',
      status: 'Tervalidasi',
    })
  })
}

export async function updateEvaluatorProfile(
  userId: number,
  evaluatorId: EvaluatorId,
  updates: { name: string; email: string; telephone: string; photo: string | null },
) {
  const name = updates.name.trim()
  const email = updates.email.trim().toLowerCase()
  const telephone = updates.telephone.trim()
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new ApiError(400, 'Isi nama dan alamat email yang valid.')
  }
  if (telephone && !/^\+?[\d ()-]{7,22}$/.test(telephone)) {
    throw new ApiError(400, 'Masukkan nomor telepon yang valid.')
  }
  if (updates.photo && !updates.photo.startsWith('data:image/')) {
    throw new ApiError(400, 'Format foto tidak didukung.')
  }
  if (updates.photo && updates.photo.length > 3_000_000) {
    throw new ApiError(400, 'Ukuran foto melebihi batas 2 MB.')
  }

  return withTransaction(async (conn) => {
    const [dups] = await conn.query<RowDataPacket[]>(
      'SELECT id FROM users WHERE LOWER(email) = ? AND id <> ? LIMIT 1',
      [email, userId],
    )
    if (dups.length) throw new ApiError(409, 'Email tersebut sudah digunakan penilai lain.')

    await conn.query(
      'UPDATE users SET nama = ?, email = ?, telepon = ?, foto = ? WHERE id = ?',
      [name, email, telephone, updates.photo, userId],
    )
    const period = await getActivePeriodRow(conn)
    await appendAudit(conn, period.id, {
      actor: evaluatorId,
      category: 'profil',
      action: 'Memperbarui profil',
      detail: `Informasi identitas ${name} diperbarui.`,
      status: 'Tervalidasi',
    })
    return loadStateInternal(conn)
  })
}

export async function updateEvaluatorPassword(
  userId: number,
  evaluatorId: EvaluatorId,
  currentPassword: string,
  nextPassword: string,
) {
  if (nextPassword.length < 8 || !/[A-Za-z]/.test(nextPassword) || !/\d/.test(nextPassword)) {
    throw new ApiError(400, 'Kata sandi baru perlu minimal 8 karakter, termasuk huruf dan angka.')
  }

  return withTransaction(async (conn) => {
    const [rows] = await conn.query<UserRow[]>('SELECT id, password_hash FROM users WHERE id = ? LIMIT 1', [userId])
    const user = rows[0]
    if (!user || !(await comparePassword(currentPassword, user.password_hash))) {
      throw new ApiError(400, 'Kata sandi saat ini tidak cocok.')
    }
    const nextHash = await hashPassword(nextPassword)
    await conn.query('UPDATE users SET password_hash = ? WHERE id = ?', [nextHash, userId])
    const period = await getActivePeriodRow(conn)
    await appendAudit(conn, period.id, {
      actor: evaluatorId,
      category: 'profil',
      action: 'Memperbarui kata sandi',
      detail: 'Kata sandi akun penilai diperbarui di basis data.',
      status: 'Tervalidasi',
    })
    return loadStateInternal(conn)
  })
}

export async function addCandidateRecord(
  actor: EvaluatorId,
  input: { name: string; nim: string; program: string; referenceScores: CriterionVector },
) {
  const name = input.name.trim()
  const nim = input.nim.trim()
  const program = input.program.trim()
  if (!name || !nim || !program) {
    throw new ApiError(400, 'Isi nama, NIM, dan program studi.')
  }

  return withTransaction(async (conn) => {
    const period = await getActivePeriodRow(conn, true)
    if (period.status === 'final') {
      throw new ApiError(409, 'Daftar kandidat tidak dapat diubah setelah hasil disahkan.')
    }

    const [criterionRows] = await conn.query<CriterionRow[]>('SELECT * FROM kriteria ORDER BY id ASC')
    for (const c of criterionRows) {
      const score = input.referenceScores[c.kode]
      const min = Number(c.nilai_min)
      const max = c.nilai_max === null ? 100000000 : Number(c.nilai_max)
      if (!Number.isFinite(score) || score < min || score > max || !matchesScorePrecision(c.kode, score)) {
        throw new ApiError(400, `${c.nama} harus mengikuti rentang ${min} sampai ${max} dan ketelitian yang ditentukan.`)
      }
    }

    const [dupNim] = await conn.query<RowDataPacket[]>(
      'SELECT id FROM alternatif WHERE periode_id = ? AND UPPER(nim) = ? LIMIT 1',
      [period.id, nim.toUpperCase()],
    )
    if (dupNim.length) throw new ApiError(409, 'NIM tersebut sudah terdaftar.')

    const [existingAlts] = await conn.query<AlternativeRow[]>(
      'SELECT kode FROM alternatif WHERE periode_id = ?',
      [period.id],
    )
    const maxNum = existingAlts.reduce((max, row) => {
      const m = /^A(\d+)$/i.exec(row.kode)
      return m ? Math.max(max, Number(m[1])) : max
    }, 0)
    const code = `A${String(maxNum + 1).padStart(2, '0')}`

    const [insertRes] = await conn.query<ResultSetHeader>(
      `INSERT INTO alternatif
        (periode_id, kode, nama, nim, prodi, terverifikasi, ipk, penghasilan_orang_tua, jumlah_tanggungan, skor_prestasi, semester)
       VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)`,
      [
        period.id,
        code,
        name,
        nim,
        program,
        input.referenceScores.C1,
        input.referenceScores.C2,
        input.referenceScores.C3,
        input.referenceScores.C4,
        input.referenceScores.C5,
      ],
    )
    const altId = insertRes.insertId

    const [sessions] = await conn.query<SessionRow[]>(
      'SELECT id FROM sesi_penilaian WHERE periode_id = ?',
      [period.id],
    )
    for (const s of sessions) {
      for (const c of criterionRows) {
        await conn.query(
          'INSERT INTO nilai_penilaian (sesi_id, alternatif_id, kriteria_id, periode_id, nilai) VALUES (?, ?, ?, ?, ?)',
          [s.id, altId, c.id, period.id, input.referenceScores[c.kode]],
        )
      }
    }

    await conn.query(
      "UPDATE sesi_penilaian SET status = 'draft', submitted_at = NULL WHERE periode_id = ?",
      [period.id],
    )
    const nextQuota = Math.max(1, period.kuota)
    await conn.query(
      "UPDATE periode_seleksi SET kuota = ?, status = 'penilaian', konsensus_at = NULL WHERE id = ?",
      [nextQuota, period.id],
    )

    await syncResultsTables(conn, period.id)
    await appendAudit(conn, period.id, {
      actor,
      category: 'kandidat',
      action: 'Menambah kandidat',
      detail: `${code} - ${name} ditambahkan ke ketiga matriks penilaian.`,
      status: 'Tervalidasi',
    })
    return loadStateInternal(conn)
  })
}

export async function deleteCandidateRecord(actor: EvaluatorId, code: string) {
  return withTransaction(async (conn) => {
    const period = await getActivePeriodRow(conn, true)
    if (period.status === 'final') {
      throw new ApiError(409, 'Daftar kandidat tidak dapat diubah setelah hasil disahkan.')
    }

    const [altRows] = await conn.query<AlternativeRow[]>(
      'SELECT id, kode, nama FROM alternatif WHERE periode_id = ? AND kode = ? LIMIT 1',
      [period.id, code],
    )
    const candidate = altRows[0]
    if (!candidate) throw new ApiError(404, 'Kandidat sudah tidak tersedia.')

    await conn.query('DELETE FROM hasil_borda WHERE periode_id = ? AND alternatif_id = ?', [period.id, candidate.id])
    await conn.query('DELETE FROM hasil_topsis WHERE periode_id = ? AND alternatif_id = ?', [period.id, candidate.id])
    await conn.query('DELETE FROM nilai_penilaian WHERE periode_id = ? AND alternatif_id = ?', [period.id, candidate.id])
    await conn.query('DELETE FROM alternatif WHERE id = ?', [candidate.id])

    await conn.query(
      "UPDATE sesi_penilaian SET status = 'draft', submitted_at = NULL WHERE periode_id = ?",
      [period.id],
    )
    const [remainingRows] = await conn.query<RowDataPacket[]>(
      'SELECT COUNT(*) AS cnt FROM alternatif WHERE periode_id = ?',
      [period.id],
    )
    const remaining = Number(remainingRows[0].cnt)
    const nextQuota = Math.max(1, Math.min(period.kuota, Math.max(1, remaining)))
    await conn.query(
      "UPDATE periode_seleksi SET kuota = ?, status = 'penilaian', konsensus_at = NULL WHERE id = ?",
      [nextQuota, period.id],
    )

    await syncResultsTables(conn, period.id)
    await appendAudit(conn, period.id, {
      actor,
      category: 'kandidat',
      action: 'Menghapus kandidat',
      detail: `${candidate.kode} - ${candidate.nama} dihapus dari ketiga matriks penilaian.`,
      status: 'Tervalidasi',
    })
    return loadStateInternal(conn)
  })
}

export async function updateEvaluatorWeights(
  userId: number,
  evaluatorId: EvaluatorId,
  weights: CriterionVector,
) {
  const validation = checkWeights(weights)
  if (!validation.valid) {
    throw new ApiError(400, 'Total bobot harus tepat 100% dan setiap nilai antara 0% sampai 100%.')
  }

  return withTransaction(async (conn) => {
    const period = await getActivePeriodRow(conn, true)
    if (period.status === 'final') throw new ApiError(409, 'Periode seleksi sudah disahkan.')

    const [sessionRows] = await conn.query<SessionRow[]>(
      'SELECT * FROM sesi_penilaian WHERE periode_id = ? AND user_id = ? LIMIT 1 FOR UPDATE',
      [period.id, userId],
    )
    const session = sessionRows[0]
    if (!session) throw new ApiError(404, 'Sesi penilaian tidak ditemukan.')
    if (session.status === 'submitted') throw new ApiError(409, 'Bobot terkunci bersama sesi penilaian.')

    const [criterionRows] = await conn.query<CriterionRow[]>('SELECT id, kode FROM kriteria')
    for (const c of criterionRows) {
      const percent = Math.round(weights[c.kode] * 10000) / 100
      await conn.query(
        'UPDATE bobot_penilai SET bobot_persen = ? WHERE sesi_id = ? AND kriteria_id = ?',
        [percent, session.id, c.id],
      )
    }

    await conn.query("UPDATE periode_seleksi SET status = 'penilaian', konsensus_at = NULL WHERE id = ?", [period.id])
    await syncResultsTables(conn, period.id)

    const label = criterionIds.map((id) => `${id} ${Math.round(weights[id] * 10000) / 100}%`).join(', ')
    await appendAudit(conn, period.id, {
      actor: evaluatorId,
      category: 'bobot',
      action: 'Menyimpan bobot kriteria',
      detail: label,
      status: 'Tervalidasi',
    })
    return loadStateInternal(conn)
  })
}

export async function updateEvaluatorScores(
  userId: number,
  evaluatorId: EvaluatorId,
  scores: Record<string, CriterionVector>,
  lock: boolean,
) {
  return withTransaction(async (conn) => {
    const period = await getActivePeriodRow(conn, true)
    if (period.status === 'final') throw new ApiError(409, 'Periode seleksi sudah disahkan.')

    const [sessionRows] = await conn.query<SessionRow[]>(
      'SELECT * FROM sesi_penilaian WHERE periode_id = ? AND user_id = ? LIMIT 1 FOR UPDATE',
      [period.id, userId],
    )
    const session = sessionRows[0]
    if (!session) throw new ApiError(404, 'Sesi penilaian tidak ditemukan.')
    if (session.status === 'submitted') throw new ApiError(409, 'Sesi penilaian sudah terkunci.')

    const [criterionRows] = await conn.query<CriterionRow[]>('SELECT * FROM kriteria ORDER BY id ASC')
    const [altRows] = await conn.query<AlternativeRow[]>(
      'SELECT id, kode FROM alternatif WHERE periode_id = ?',
      [period.id],
    )
    if (!altRows.length) throw new ApiError(400, 'Belum ada kandidat dalam periode ini.')

    for (const alt of altRows) {
      const row = scores[alt.kode]
      if (!row) throw new ApiError(400, `Nilai untuk kandidat ${alt.kode} belum lengkap.`)
      for (const c of criterionRows) {
        const value = row[c.kode]
        const min = Number(c.nilai_min)
        const max = c.nilai_max === null ? 100000000 : Number(c.nilai_max)
        if (!Number.isFinite(value) || value < min || value > max || !matchesScorePrecision(c.kode, value)) {
          throw new ApiError(400, `Nilai ${alt.kode}/${c.kode} harus berada di rentang ${min}-${max}.`)
        }
        await conn.query(
          `INSERT INTO nilai_penilaian (sesi_id, alternatif_id, kriteria_id, periode_id, nilai)
           VALUES (?, ?, ?, ?, ?)
           ON DUPLICATE KEY UPDATE nilai = VALUES(nilai)`,
          [session.id, alt.id, c.id, period.id, value],
        )
      }
    }

    if (lock) {
      const [weightRows] = await conn.query<WeightRow[]>(
        `SELECT k.kode, b.bobot_persen FROM bobot_penilai b
         JOIN kriteria k ON k.id = b.kriteria_id WHERE b.sesi_id = ?`,
        [session.id],
      )
      const weightSum = weightRows.reduce((sum, r) => sum + Number(r.bobot_persen), 0)
      if (Math.abs(weightSum - 100) > 1e-4) {
        throw new ApiError(400, 'Total bobot kriteria harus 100% sebelum mengunci penilaian.')
      }
      await conn.query(
        "UPDATE sesi_penilaian SET status = 'submitted', submitted_at = NOW() WHERE id = ?",
        [session.id],
      )
      await appendAudit(conn, period.id, {
        actor: evaluatorId,
        category: 'penilaian',
        action: 'Finalisasi TOPSIS',
        detail: `${evaluatorId} mengunci nilai dan bobot untuk ${altRows.length} kandidat.`,
        status: 'Terkunci',
      })
    } else {
      await appendAudit(conn, period.id, {
        actor: evaluatorId,
        category: 'penilaian',
        action: 'Menyimpan draf penilaian',
        detail: `Matriks ${altRows.length} kandidat disimpan pada sesi ini.`,
        status: 'Draf',
      })
    }

    await conn.query("UPDATE periode_seleksi SET status = 'penilaian', konsensus_at = NULL WHERE id = ?", [period.id])
    await syncResultsTables(conn, period.id)
    return loadStateInternal(conn)
  })
}

export async function updatePeriodQuota(actor: EvaluatorId, quota: number) {
  if (actor !== coordinator) throw new ApiError(403, 'Aksi ini tersedia untuk peran Kemahasiswaan.')

  return withTransaction(async (conn) => {
    const period = await getActivePeriodRow(conn, true)
    if (period.status === 'final') throw new ApiError(409, 'Kuota terkunci setelah pengesahan.')

    const [countRows] = await conn.query<RowDataPacket[]>(
      'SELECT COUNT(*) AS cnt FROM alternatif WHERE periode_id = ?',
      [period.id],
    )
    const count = Number(countRows[0].cnt)
    if (!Number.isInteger(quota) || quota < 1 || quota > count) {
      throw new ApiError(400, `Kuota harus bilangan bulat antara 1 dan ${count}.`)
    }
    if (quota === period.kuota) return loadStateInternal(conn)

    const previousQuota = period.kuota
    await conn.query(
      "UPDATE periode_seleksi SET kuota = ?, status = 'penilaian', konsensus_at = NULL WHERE id = ?",
      [quota, period.id],
    )
    await syncResultsTables(conn, period.id)
    const state = await loadStateInternal(conn)
    const pendingTie = state.borda?.pendingTie ?? []
    await appendAudit(conn, period.id, {
      actor,
      category: 'periode',
      action: 'Memperbarui kuota penerima',
      detail: `Kuota berubah dari ${previousQuota} menjadi ${quota}${pendingTie.length ? `. Seri batas kuota: ${pendingTie.join(', ')}.` : '.'}`,
      status: pendingTie.length ? 'Perlu Tindakan' : 'Tervalidasi',
    })
    return loadStateInternal(conn)
  })
}

export async function createPeriodDraft(
  actor: EvaluatorId,
  draft: { code: string; name: string; startsOn: string; endsOn: string; quota: number },
) {
  if (actor !== coordinator) throw new ApiError(403, 'Aksi ini tersedia untuk peran Kemahasiswaan.')
  const code = draft.code.trim().toUpperCase()
  const name = draft.name.trim()
  if (!/^[A-Z0-9-]{3,24}$/.test(code) || !name) {
    throw new ApiError(400, 'Gunakan kode unik (3-24 huruf, angka, atau tanda hubung) dan isi nama periode.')
  }
  if (!draft.startsOn || !draft.endsOn || draft.startsOn > draft.endsOn) {
    throw new ApiError(400, 'Tanggal mulai harus sama dengan atau mendahului tanggal selesai.')
  }
  if (!Number.isInteger(draft.quota) || draft.quota < 1) {
    throw new ApiError(400, 'Kuota minimal 1 mahasiswa.')
  }

  return withTransaction(async (conn) => {
    const [existing] = await conn.query<RowDataPacket[]>(
      'SELECT id FROM periode_seleksi WHERE kode = ? LIMIT 1',
      [code],
    )
    if (existing.length) throw new ApiError(409, 'Kode periode sudah terdaftar.')

    const [insertRes] = await conn.query<ResultSetHeader>(
      `INSERT INTO periode_seleksi (kode, nama, tanggal_mulai, tanggal_selesai, kuota, status)
       VALUES (?, ?, ?, ?, ?, 'draft')`,
      [code, name, draft.startsOn, draft.endsOn, draft.quota],
    )
    await appendAudit(conn, insertRes.insertId, {
      actor,
      category: 'periode',
      action: 'Membuat draf periode',
      detail: `${code} - ${name} (kuota ${draft.quota}).`,
      status: 'Draf',
    })
    return loadStateInternal(conn)
  })
}

export async function runBordaConsensus(actor: EvaluatorId) {
  if (actor !== coordinator) throw new ApiError(403, 'Aksi ini tersedia untuk peran Kemahasiswaan.')

  return withTransaction(async (conn) => {
    const period = await getActivePeriodRow(conn, true)
    if (period.status === 'final') throw new ApiError(409, 'Hasil periode ini sudah disahkan.')

    const state = await loadStateInternal(conn)
    if (!state.allLocked || !state.borda) {
      throw new ApiError(400, 'Ketiga sesi penilai perlu terkunci terlebih dahulu.')
    }
    if (state.borda.pendingTie.length) {
      throw new ApiError(409, 'Selesaikan seri batas kuota sebelum menjalankan konsensus.')
    }

    await conn.query(
      "UPDATE periode_seleksi SET status = 'siap_konsensus', konsensus_at = NOW() WHERE id = ?",
      [period.id],
    )
    await syncResultsTables(conn, period.id)
    await appendAudit(conn, period.id, {
      actor,
      category: 'konsensus',
      action: 'Menjalankan konsensus Borda',
      detail: `Kuota ${state.quota}: ${state.borda.selected.join(', ')}.`,
      status: 'Tervalidasi',
    })
    return loadStateInternal(conn)
  })
}

export async function finalizePeriodDecision(userId: number, actor: EvaluatorId) {
  if (actor !== coordinator) throw new ApiError(403, 'Aksi ini tersedia untuk peran Kemahasiswaan.')

  return withTransaction(async (conn) => {
    const period = await getActivePeriodRow(conn, true)
    if (period.status === 'final') throw new ApiError(409, 'Hasil periode ini sudah disahkan.')

    const state = await loadStateInternal(conn)
    if (!state.allLocked || !state.consensus) {
      throw new ApiError(400, 'Jalankan konsensus Borda setelah ketiga sesi terkunci terlebih dahulu.')
    }
    if (state.consensus.borda.pendingTie.length) {
      throw new ApiError(409, 'Selesaikan seri batas kuota sebelum mengesahkan hasil.')
    }

    const docNumber = `UNC/BA-GDSS/${period.kode}/001`
    const signers = evaluatorIds.map((id) => {
      const p = state.profiles[id]
      const roleName = id === 'kemahasiswaan' ? 'Kemahasiswaan' : id === 'dosen-wali' ? 'Dosen Wali' : 'Pengelola Beasiswa'
      const fullName = [p.name, p.title].filter(Boolean).join(', ')
      return {
        id,
        role: roleName,
        name: fullName,
        weights: { ...state.sessions[id].weights },
        lockedAt: state.sessions[id].submittedAt,
      }
    })

    const approvedAt = new Date().toISOString()
    const payload = {
      number: docNumber,
      periodCode: period.kode,
      periodName: period.nama,
      ranAt: state.consensus.ranAt,
      approvedAt,
      approvedBy: coordinator,
      concordance: kendallW(state.topsis),
      borda: state.consensus.borda,
      signers,
    }
    const encoded = JSON.stringify(payload)
    const hash = createHash('sha256').update(encoded).digest('hex')
    const signatures = signers.map(({ id }) => {
      const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
      const signature = sign('sha256', Buffer.from(encoded), privateKey).toString('hex')
      return {
        evaluatorId: id,
        signature,
        publicKey: publicKey.export({ format: 'jwk' }),
      }
    })

    await conn.query(
      `UPDATE periode_seleksi
       SET status = 'final',
           disahkan_oleh = ?,
           disahkan_at = NOW(),
           nomor_berita_acara = ?,
           payload_pengesahan = ?,
           hash_pengesahan = ?,
           signatures_pengesahan = ?
       WHERE id = ?`,
      [userId, docNumber, encoded, hash, JSON.stringify(signatures), period.id],
    )

    await appendAudit(conn, period.id, {
      actor,
      category: 'pengesahan',
      action: 'Mengesahkan hasil akhir',
      detail: `${docNumber}. SHA-256 berita acara: ${hash}`,
      status: 'Terkunci',
    })
    return loadStateInternal(conn)
  })
}

function extractSeedInserts(sql: string) {
  const start = sql.indexOf('START TRANSACTION;')
  if (start === -1) throw new ApiError(500, 'Berkas seed basis data tidak valid.')
  const section = sql.slice(start + 'START TRANSACTION;'.length)
  const statements: string[] = []
  let current = ''
  let inQuote = false

  for (let i = 0; i < section.length; i += 1) {
    const ch = section[i]
    if (inQuote) {
      current += ch
      if (ch === '\\' && i + 1 < section.length) {
        i += 1
        current += section[i]
      } else if (ch === "'" && section[i + 1] === "'") {
        i += 1
        current += "'"
      } else if (ch === "'") {
        inQuote = false
      }
      continue
    }

    if (ch === "'") {
      inQuote = true
      current += ch
      continue
    }

    if (ch === ';') {
      const trimmed = current.trim()
      current = ''
      if (trimmed.toUpperCase() === 'COMMIT') break
      if (trimmed.toUpperCase().startsWith('INSERT INTO ')) {
        statements.push(trimmed)
      }
      continue
    }

    current += ch
  }

  if (statements.length < 10) {
    throw new ApiError(500, 'Data seed tidak lengkap untuk menjalankan reset.')
  }
  return statements
}

function loadSeedSql() {
  const candidates = [
    process.env.SEED_SQL_PATH,
    path.resolve(process.cwd(), 'seed/01_gdss_beasiswa.sql'),
    path.resolve(process.cwd(), '../db/init/01_gdss_beasiswa.sql'),
  ].filter((entry): entry is string => Boolean(entry))

  for (const candidate of candidates) {
    try {
      return readFileSync(candidate, 'utf8')
    } catch {
      continue
    }
  }
  throw new ApiError(500, 'Berkas seed basis data tidak ditemukan di server.')
}

export async function resetSystemData(userId: number, actor: EvaluatorId) {
  if (actor !== coordinator) throw new ApiError(403, 'Aksi ini tersedia untuk peran Kemahasiswaan.')

  const sql = loadSeedSql()
  const inserts = extractSeedInserts(sql)

  return withTransaction(async (conn) => {
    const tablesToClear = [
      'audit_logs',
      'hasil_borda',
      'hasil_topsis',
      'nilai_penilaian',
      'bobot_penilai',
      'sesi_penilaian',
      'alternatif',
      'periode_seleksi',
      'kriteria',
      'users',
    ] as const

    for (const table of tablesToClear) {
      await conn.query(`DELETE FROM \`${table}\``)
    }
    for (const statement of inserts) {
      await conn.query(statement)
    }
    await conn.query('UPDATE users SET last_login_at = NOW() WHERE id = ?', [userId])
    return loadStateInternal(conn)
  })
}
