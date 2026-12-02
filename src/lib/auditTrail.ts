import { toCsv } from './csv.ts'
import { buildXlsx } from './xlsx.ts'
import type { AuditEvent, AuditRecord } from '../types/index.ts'

export type { AuditEvent, AuditRecord, AuditStatus } from '../types/index.ts'

export const auditCategories = {
  kandidat: 'Data Mahasiswa',
  akses: 'Akses',
  profil: 'Profil',
  bobot: 'Pembobotan',
  penilaian: 'Penilaian',
  periode: 'Periode',
  konsensus: 'Konsensus',
  pengesahan: 'Pengesahan',
} as const

type AuditPayload = AuditEvent & {
  sequence: number
  recordedAt: string
  previousHash: string | null
}

const encoder = new TextEncoder()

async function sha256Hex(value: string) {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Gunakan localhost atau HTTPS untuk verifikasi kriptografi.')
  }
  const buffer = await globalThis.crypto.subtle.digest('SHA-256', encoder.encode(value))
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export async function createAuditRecord(event: AuditEvent, recordedAt: string, previous: AuditRecord | undefined) {
  const payload: AuditPayload = {
    sequence: (previous?.sequence ?? 0) + 1,
    recordedAt,
    ...event,
    previousHash: previous?.hash ?? null,
  }
  return { ...payload, hash: await sha256Hex(JSON.stringify(payload)) }
}

export async function verifyAuditChain(records: readonly AuditRecord[]) {
  let previousHash: string | null = null
  for (const [index, record] of records.entries()) {
    const { hash, ...payload } = record
    if (payload.sequence !== index + 1 || payload.previousHash !== previousHash || hash !== await sha256Hex(JSON.stringify(payload))) {
      return false
    }
    previousHash = hash
  }
  return true
}

const wibClock = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'medium',
})
const wibDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
})

export function formatWIB(iso: string) {
  return wibClock.format(new Date(iso)) + ' WIB'
}

export function dayWIB(iso: string) {
  const parts = wibDate.formatToParts(new Date(iso))
  return ['year', 'month', 'day'].map((kind) => parts.find((part) => part.type === kind)?.value).join('-')
}

export function shortHash(hash: string) {
  return hash.slice(0, 10) + '...' + hash.slice(-6)
}

const auditHeadings = ['Urutan', 'Waktu (WIB)', 'Pengguna / Peran', 'Kategori', 'Aksi', 'Detail Transaksi', 'Status', 'Hash Sebelumnya', 'Hash SHA-256'] as const

export function auditCsv(records: readonly AuditRecord[], actorLabel: (actor: AuditRecord['actor']) => string) {
  const rows = records.map((record) => [
    record.sequence, formatWIB(record.recordedAt), actorLabel(record.actor), auditCategories[record.category],
    record.action, record.detail, record.status, record.previousHash ?? '', record.hash,
  ])
  return toCsv([auditHeadings, ...rows])
}

export function auditXlsx(records: readonly AuditRecord[], actorLabel: (actor: AuditRecord['actor']) => string) {
  const rows = records.map((record) => [
    { value: record.sequence, format: 'int' as const },
    { value: formatWIB(record.recordedAt), format: 'text' as const },
    { value: actorLabel(record.actor), format: 'text' as const },
    { value: auditCategories[record.category], format: 'text' as const },
    { value: record.action, format: 'text' as const },
    { value: record.detail, format: 'text' as const },
    { value: record.status, format: 'text' as const },
    { value: record.previousHash ?? '', format: 'text' as const },
    { value: record.hash, format: 'text' as const },
  ])
  return buildXlsx([{
    name: 'Audit Trail',
    headers: auditHeadings,
    rows,
    columnWidths: [10, 24, 22, 18, 28, 44, 16, 48, 48],
  }])
}
