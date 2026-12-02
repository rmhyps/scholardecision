function csvCell(value: string | number, delimiter: string) {
  const text = String(value)
  const safe = typeof value === 'string' && /^(?:[\t\r\n]|\s*[=+@]|\s*-(?!$))/.test(text) ? "'" + text : text
  const needsQuotes = safe.includes(delimiter) || safe.includes('"') || safe.includes('\r') || safe.includes('\n')
  return needsQuotes ? '"' + safe.replaceAll('"', '""') + '"' : safe
}

export function toCsv(rows: readonly (readonly (string | number)[])[], delimiter = ';') {
  return '\uFEFF' + rows.map((row) => row.map((cell) => csvCell(cell, delimiter)).join(delimiter)).join('\r\n')
}

export function downloadFile(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}

export function downloadCsv(csv: string, name: string) {
  downloadFile(new Blob([csv], { type: 'text/csv;charset=utf-8' }), name)
}

export function downloadXlsx(bytes: Uint8Array<ArrayBuffer>, name: string) {
  downloadFile(
    new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    name,
  )
}
