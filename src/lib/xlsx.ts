export type ExcelCellFormat = 'text' | 'int' | 'decimal2' | 'decimal6' | 'score'

export interface ExcelCell {
  value: string | number
  format?: ExcelCellFormat
  emphasis?: boolean
}

export interface ExcelSheet {
  name: string
  headers: readonly string[]
  rows: readonly (readonly (string | number | ExcelCell)[])[]
  highlightRows?: ReadonlySet<number>
  columnWidths?: readonly number[]
}

const encoder = new TextEncoder()

const crcTable = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1)
    }
    table[n] = c >>> 0
  }
  return table
})()

function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff
  for (let i = 0; i < bytes.length; i += 1) {
    crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function escapeXml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
}

function safeText(value: string) {
  return /^(?:[\t\r\n]|\s*[=+@]|\s*-(?!$))/.test(value) ? "'" + value : value
}

function columnName(index: number) {
  let n = index + 1
  let name = ''
  while (n > 0) {
    const rem = (n - 1) % 26
    name = String.fromCharCode(65 + rem) + name
    n = Math.floor((n - 1) / 26)
  }
  return name
}

function sanitizeSheetName(name: string, fallbackIndex: number) {
  const cleaned = name.replace(/[\\/*?:[\]]/g, ' ').trim().slice(0, 31)
  return cleaned || `Sheet${fallbackIndex + 1}`
}

function normalizeCell(cell: string | number | ExcelCell): ExcelCell {
  if (typeof cell === 'object' && cell !== null) return cell
  return { value: cell, format: typeof cell === 'number' ? 'score' : 'text' }
}

function styleIndex(format: ExcelCellFormat, highlighted: boolean, emphasis: boolean) {
  if (emphasis && format === 'text') return 6
  if (highlighted) {
    if (format === 'int') return 8
    if (format === 'decimal2') return 9
    if (format === 'decimal6') return 10
    if (format === 'score') return 11
    return 7
  }
  if (format === 'int') return 2
  if (format === 'decimal2') return 3
  if (format === 'decimal6') return 4
  if (format === 'score') return 5
  return 0
}

function buildStylesXml() {
  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
    '<numFmts count="3">',
    '<numFmt numFmtId="164" formatCode="0.00"/>',
    '<numFmt numFmtId="165" formatCode="0.000000"/>',
    '<numFmt numFmtId="167" formatCode="0"/>',
    '</numFmts>',
    '<fonts count="3">',
    '<font><sz val="10"/><color rgb="FF0F172A"/><name val="Segoe UI"/></font>',
    '<font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Segoe UI"/></font>',
    '<font><b/><sz val="10"/><color rgb="FF08745E"/><name val="Segoe UI"/></font>',
    '</fonts>',
    '<fills count="4">',
    '<fill><patternFill patternType="none"/></fill>',
    '<fill><patternFill patternType="gray125"/></fill>',
    '<fill><patternFill patternType="solid"><fgColor rgb="FF102847"/><bgColor indexed="64"/></patternFill></fill>',
    '<fill><patternFill patternType="solid"><fgColor rgb="FFF0FDFA"/><bgColor indexed="64"/></patternFill></fill>',
    '</fills>',
    '<borders count="2">',
    '<border><left/><right/><top/><bottom/><diagonal/></border>',
    '<border>',
    '<left style="thin"><color rgb="FFCBD5E1"/></left>',
    '<right style="thin"><color rgb="FFCBD5E1"/></right>',
    '<top style="thin"><color rgb="FFCBD5E1"/></top>',
    '<bottom style="thin"><color rgb="FFCBD5E1"/></bottom>',
    '<diagonal/>',
    '</border>',
    '</borders>',
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>',
    '<cellXfs count="12">',
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="left"/></xf>',
    '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="left" wrapText="1"/></xf>',
    '<xf numFmtId="167" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="right"/></xf>',
    '<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="right"/></xf>',
    '<xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="right"/></xf>',
    '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="right"/></xf>',
    '<xf numFmtId="0" fontId="2" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="left"/></xf>',
    '<xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="left"/></xf>',
    '<xf numFmtId="167" fontId="0" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="right"/></xf>',
    '<xf numFmtId="164" fontId="0" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="right"/></xf>',
    '<xf numFmtId="165" fontId="0" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="right"/></xf>',
    '<xf numFmtId="0" fontId="0" fillId="3" borderId="1" xfId="0" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" horizontal="right"/></xf>',
    '</cellXfs>',
    '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>',
    '</styleSheet>',
  ].join('')
}

function buildSheetXml(sheet: ExcelSheet) {
  const widths = sheet.headers.map((header, colIndex) => {
    if (sheet.columnWidths?.[colIndex]) return sheet.columnWidths[colIndex]
    let maxLen = header.length
    for (const row of sheet.rows) {
      const raw = row[colIndex]
      if (raw === undefined) continue
      const cell = normalizeCell(raw)
      const displayLen = typeof cell.value === 'number'
        ? cell.format === 'decimal6'
          ? 10
          : cell.format === 'decimal2'
            ? 6
            : String(cell.value).length
        : String(cell.value).length
      if (displayLen > maxLen) maxLen = displayLen
    }
    return Math.min(48, Math.max(10, maxLen + 4))
  })

  const colsXml = widths
    .map((width, index) => `<col min="${index + 1}" max="${index + 1}" width="${width}" customWidth="1"/>`)
    .join('')

  const headerCells = sheet.headers
    .map((label, colIndex) => {
      const ref = `${columnName(colIndex)}1`
      return `<c r="${ref}" t="inlineStr" s="1"><is><t xml:space="preserve">${escapeXml(label)}</t></is></c>`
    })
    .join('')

  const bodyRows = sheet.rows
    .map((row, rowIndex) => {
      const excelRow = rowIndex + 2
      const highlighted = Boolean(sheet.highlightRows?.has(rowIndex))
      const cellsXml = sheet.headers
        .map((_, colIndex) => {
          const ref = `${columnName(colIndex)}${excelRow}`
          const cell = normalizeCell(row[colIndex] ?? '')
          const format = cell.format ?? (typeof cell.value === 'number' ? 'score' : 'text')
          const style = styleIndex(format, highlighted, Boolean(cell.emphasis))
          if (typeof cell.value === 'number' && Number.isFinite(cell.value) && format !== 'text') {
            return `<c r="${ref}" s="${style}"><v>${cell.value}</v></c>`
          }
          const text = escapeXml(safeText(String(cell.value)))
          return `<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${text}</t></is></c>`
        })
        .join('')
      return `<row r="${excelRow}" ht="20" customHeight="1">${cellsXml}</row>`
    })
    .join('')

  const lastCol = columnName(Math.max(0, sheet.headers.length - 1))
  const lastRow = sheet.rows.length + 1
  const filterXml = sheet.headers.length > 0 ? `<autoFilter ref="A1:${lastCol}${lastRow}"/>` : ''

  return [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
    `<dimension ref="A1:${lastCol}${lastRow}"/>`,
    '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>',
    '<sheetFormatPr defaultRowHeight="20"/>',
    `<cols>${colsXml}</cols>`,
    `<sheetData><row r="1" ht="24" customHeight="1">${headerCells}</row>${bodyRows}</sheetData>`,
    filterXml,
    '</worksheet>',
  ].join('')
}

function buildZip(entries: readonly { path: string; data: Uint8Array }[]) {
  const localChunks: Uint8Array[] = []
  const centralChunks: Uint8Array[] = []
  let offset = 0

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.path)
    const crc = crc32(entry.data)
    const size = entry.data.length

    const local = new Uint8Array(30 + nameBytes.length)
    const localView = new DataView(local.buffer)
    localView.setUint32(0, 0x04034b50, true)
    localView.setUint16(4, 20, true)
    localView.setUint16(6, 0x0800, true)
    localView.setUint16(8, 0, true)
    localView.setUint16(10, 0, true)
    localView.setUint16(12, 0x5a21, true)
    localView.setUint32(14, crc, true)
    localView.setUint32(18, size, true)
    localView.setUint32(22, size, true)
    localView.setUint16(26, nameBytes.length, true)
    localView.setUint16(28, 0, true)
    local.set(nameBytes, 30)

    const central = new Uint8Array(46 + nameBytes.length)
    const centralView = new DataView(central.buffer)
    centralView.setUint32(0, 0x02014b50, true)
    centralView.setUint16(4, 20, true)
    centralView.setUint16(6, 20, true)
    centralView.setUint16(8, 0x0800, true)
    centralView.setUint16(10, 0, true)
    centralView.setUint16(12, 0, true)
    centralView.setUint16(14, 0x5a21, true)
    centralView.setUint32(16, crc, true)
    centralView.setUint32(20, size, true)
    centralView.setUint32(24, size, true)
    centralView.setUint16(28, nameBytes.length, true)
    centralView.setUint16(30, 0, true)
    centralView.setUint16(32, 0, true)
    centralView.setUint16(34, 0, true)
    centralView.setUint16(36, 0, true)
    centralView.setUint32(38, 0, true)
    centralView.setUint32(42, offset, true)
    central.set(nameBytes, 46)

    localChunks.push(local, entry.data)
    centralChunks.push(central)
    offset += local.length + size
  }

  const centralSize = centralChunks.reduce((sum, chunk) => sum + chunk.length, 0)
  const end = new Uint8Array(22)
  const endView = new DataView(end.buffer)
  endView.setUint32(0, 0x06054b50, true)
  endView.setUint16(4, 0, true)
  endView.setUint16(6, 0, true)
  endView.setUint16(8, entries.length, true)
  endView.setUint16(10, entries.length, true)
  endView.setUint32(12, centralSize, true)
  endView.setUint32(16, offset, true)
  endView.setUint16(20, 0, true)

  const totalSize = offset + centralSize + end.length
  const output = new Uint8Array(totalSize)
  let cursor = 0
  for (const chunk of [...localChunks, ...centralChunks, end]) {
    output.set(chunk, cursor)
    cursor += chunk.length
  }
  return output
}

export function buildXlsx(sheets: readonly ExcelSheet[]) {
  const safeSheets = sheets.map((sheet, index) => ({
    ...sheet,
    name: sanitizeSheetName(sheet.name, index),
  }))

  const sheetOverrides = safeSheets
    .map((_, index) => `<Override PartName="/xl/worksheets/sheet${index + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`)
    .join('')

  const contentTypesXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
    '<Default Extension="xml" ContentType="application/xml"/>',
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
    sheetOverrides,
    '</Types>',
  ].join('')

  const rootRelsXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>',
    '</Relationships>',
  ].join('')

  const sheetDefs = safeSheets
    .map((sheet, index) => `<sheet name="${escapeXml(sheet.name)}" sheetId="${index + 1}" r:id="rId${index + 1}"/>`)
    .join('')

  const workbookXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
    `<sheets>${sheetDefs}</sheets>`,
    '</workbook>',
  ].join('')

  const workbookRels = [
    ...safeSheets.map((_, index) => `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${index + 1}.xml"/>`),
    `<Relationship Id="rId${safeSheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>`,
  ].join('')

  const workbookRelsXml = [
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    workbookRels,
    '</Relationships>',
  ].join('')

  const entries: { path: string; data: Uint8Array }[] = [
    { path: '[Content_Types].xml', data: encoder.encode(contentTypesXml) },
    { path: '_rels/.rels', data: encoder.encode(rootRelsXml) },
    { path: 'xl/workbook.xml', data: encoder.encode(workbookXml) },
    { path: 'xl/_rels/workbook.xml.rels', data: encoder.encode(workbookRelsXml) },
    { path: 'xl/styles.xml', data: encoder.encode(buildStylesXml()) },
    ...safeSheets.map((sheet, index) => ({
      path: `xl/worksheets/sheet${index + 1}.xml`,
      data: encoder.encode(buildSheetXml(sheet)),
    })),
  ]

  return buildZip(entries)
}
