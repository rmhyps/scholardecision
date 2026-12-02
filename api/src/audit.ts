import { createHash } from 'node:crypto'
import type mysql from 'mysql2/promise'
import type { RowDataPacket } from 'mysql2/promise'
import type { AuditRecord } from './types.js'

export interface AuditEventInput {
  actor: AuditRecord['actor']
  category: AuditRecord['category']
  action: string
  detail: string
  status: AuditRecord['status']
}

interface LastAuditRow extends RowDataPacket {
  sequence_no: number
  hash: string
}

export interface AuditDbRow extends RowDataPacket {
  sequence_no: number
  recorded_at: string
  actor: AuditRecord['actor']
  category: AuditRecord['category']
  action: string
  detail: string
  status: AuditRecord['status']
  previous_hash: string | null
  hash: string
}

function sha256(value: string) {
  return createHash('sha256').update(value).digest('hex')
}

export async function appendAudit(
  conn: mysql.PoolConnection,
  periodeId: number | null,
  event: AuditEventInput,
): Promise<AuditRecord> {
  const [rows] = await conn.query<LastAuditRow[]>(
    'SELECT sequence_no, hash FROM audit_logs ORDER BY sequence_no DESC LIMIT 1 FOR UPDATE',
  )
  const previous = rows[0]
  const sequence = (previous?.sequence_no ?? 0) + 1
  const recordedAt = new Date().toISOString()
  const previousHash = previous?.hash ?? null

  const payload = {
    sequence,
    recordedAt,
    actor: event.actor,
    category: event.category,
    action: event.action,
    detail: event.detail,
    status: event.status,
    previousHash,
  }
  const hash = sha256(JSON.stringify(payload))

  await conn.query(
    `INSERT INTO audit_logs
      (periode_id, sequence_no, recorded_at, actor, category, action, detail, status, previous_hash, hash)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      periodeId,
      sequence,
      recordedAt,
      event.actor,
      event.category,
      event.action,
      event.detail,
      event.status,
      previousHash,
      hash,
    ],
  )

  return { ...payload, hash }
}

export function mapAuditRows(rows: AuditDbRow[]): { records: AuditRecord[]; valid: boolean } {
  let expectedPrev: string | null = null
  let valid = true
  const records: AuditRecord[] = rows.map((row, index) => {
    const payload = {
      sequence: row.sequence_no,
      recordedAt: row.recorded_at,
      actor: row.actor,
      category: row.category,
      action: row.action,
      detail: row.detail,
      status: row.status,
      previousHash: row.previous_hash,
    }
    const recomputed = sha256(JSON.stringify(payload))
    if (
      payload.sequence !== index + 1
      || payload.previousHash !== expectedPrev
      || recomputed !== row.hash
    ) {
      valid = false
    }
    expectedPrev = row.hash
    return { ...payload, hash: row.hash }
  })
  return { records, valid }
}
