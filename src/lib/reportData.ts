import { toCsv } from './csv.ts'
import { formatIPK, formatPrecision, formatScore } from './gdssFormat.ts'
import { buildXlsx } from './xlsx.ts'
import type { ExcelCell, ExcelSheet } from './xlsx.ts'
import type { TopsisByEvaluator } from './selectionWorkflow.ts'
import type { BordaResult, BordaStatus, Candidate } from '../types/index.ts'

export const institution = [
  'KEMENTERIAN AGAMA REPUBLIK INDONESIA',
  'UNIVERSITAS ISLAM NEGERI MAULANA MALIK IBRAHIM MALANG',
  'Biro Kemahasiswaan',
] as const

export const reportTitle = 'BERITA ACARA HASIL KONSENSUS BORDA SELEKSI BEASISWA'
export const reportNotice = 'DOKUMEN KEPUTUSAN SELEKSI BEASISWA · SCHOLARDECISION'
export const reportStatusLabels: Record<BordaStatus, string> = {
  lolos: 'Direkomendasikan',
  cadangan: 'Cadangan',
  'perlu-penyelesaian-seri': 'Menunggu penyelesaian seri',
}

const concordanceNumber = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 3, maximumFractionDigits: 3 })

export function concordanceLabel(value: number | null) {
  return value === null ? 'Tidak terdefinisi' : concordanceNumber.format(value)
}

export function toReportRows(alternatives: readonly Candidate[], borda: BordaResult | null) {
  const candidates = new Map(alternatives.map((candidate) => [candidate.id, candidate]))
  return (borda?.rankings ?? []).flatMap((ranking) => {
    const candidate = candidates.get(ranking.alternativeId)
    if (!candidate) return []
    return [{
      code: candidate.id,
      rank: ranking.rank,
      name: candidate.name,
      nim: candidate.nim ?? '-',
      program: candidate.program ?? '-',
      ipk: candidate.referenceScores.C1,
      points: ranking.totalPoints,
      status: ranking.status,
    }]
  })
}

export type ReportRows = ReturnType<typeof toReportRows>

const reportHeadings = [
  'Peringkat', 'Kode', 'Nama', 'NIM', 'Program Studi', 'IPK', 'Poin Borda', 'Status Kuota',
  'TOPSIS Kemahasiswaan', 'TOPSIS Dosen Wali', 'TOPSIS Pengelola Beasiswa',
  'Nomor Berita Acara', 'Status Dokumen',
] as const

function preferenceLookup(topsis: TopsisByEvaluator) {
  const mapOf = (result: TopsisByEvaluator[keyof TopsisByEvaluator]) =>
    new Map(result?.rankings.map(({ alternativeId, preference }) => [alternativeId, preference]))
  return {
    studentAffairs: mapOf(topsis.kemahasiswaan),
    academic: mapOf(topsis['dosen-wali']),
    financial: mapOf(topsis['pengelola-beasiswa']),
  }
}

export function reportCsv(rows: ReportRows, number: string, approved: boolean, topsis: TopsisByEvaluator) {
  const { studentAffairs, academic, financial } = preferenceLookup(topsis)
  const formatPref = (value: number | undefined) => (value === undefined ? '' : formatPrecision(value))
  const records = rows.map(({ rank, code, name, nim, program, ipk, points, status }) => [
    formatScore(rank), code, name, nim, program, formatIPK(ipk), formatScore(points), reportStatusLabels[status],
    formatPref(studentAffairs.get(code)), formatPref(academic.get(code)), formatPref(financial.get(code)),
    number, approved ? 'Disahkan' : 'Draf',
  ])
  return toCsv([reportHeadings, ...records])
}

export interface ReportExcelMeta {
  periodCode?: string
  periodName?: string
  quota?: number
  concordance?: string
  approvedAt?: string
}

export function reportXlsx(
  rows: ReportRows,
  number: string,
  approved: boolean,
  topsis: TopsisByEvaluator,
  meta?: ReportExcelMeta,
) {
  const { studentAffairs, academic, financial } = preferenceLookup(topsis)
  const prefCell = (value: number | undefined): ExcelCell =>
    value === undefined ? { value: '', format: 'text' } : { value, format: 'decimal6' }

  const highlightRows = new Set<number>()
  const sheetRows: (string | number | ExcelCell)[][] = rows.map((row, index) => {
    if (row.status === 'lolos') highlightRows.add(index)
    return [
      { value: row.rank, format: 'score' },
      { value: row.code, format: 'text' },
      { value: row.name, format: 'text' },
      { value: row.nim, format: 'text' },
      { value: row.program, format: 'text' },
      { value: row.ipk, format: 'decimal2' },
      { value: row.points, format: 'score' },
      { value: reportStatusLabels[row.status], format: 'text', emphasis: row.status === 'lolos' },
      prefCell(studentAffairs.get(row.code)),
      prefCell(academic.get(row.code)),
      prefCell(financial.get(row.code)),
      { value: number, format: 'text' },
      { value: approved ? 'Disahkan' : 'Draf', format: 'text' },
    ]
  })

  const sheets: ExcelSheet[] = [{
    name: 'Rekap Seleksi',
    headers: reportHeadings,
    rows: sheetRows,
    highlightRows,
    columnWidths: [11, 8, 24, 14, 22, 8, 12, 24, 22, 20, 25, 28, 15],
  }]

  if (meta) {
    sheets.push({
      name: 'Info Dokumen',
      headers: ['Keterangan', 'Nilai'],
      rows: [
        ['Institusi', institution[1]],
        ['Unit', institution[2]],
        ['Nomor Berita Acara', number],
        ['Kode Periode', meta.periodCode ?? '-'],
        ['Nama Periode', meta.periodName ?? '-'],
        ['Status Dokumen', approved ? 'Disahkan' : 'Draf'],
        ['Kuota Penerima', meta.quota !== undefined ? `${meta.quota} mahasiswa` : '-'],
        ['Konsistensi Kendall W', meta.concordance ?? '-'],
        ['Waktu Pengesahan', meta.approvedAt ?? 'Menunggu pengesahan'],
      ],
      columnWidths: [24, 52],
    })
  }

  return buildXlsx(sheets)
}
