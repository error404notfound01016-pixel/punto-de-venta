import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import { downloadCsv, reportStamp, rowsToCsv } from './csv'

export type ExportFormat = 'csv' | 'excel' | 'pdf'

export type TableCell = string | number | null | undefined
export type TableRows = TableCell[][]

export const EXPORT_FORMATS: { id: ExportFormat; label: string }[] = [
  { id: 'csv', label: 'CSV' },
  { id: 'excel', label: 'Excel' },
  { id: 'pdf', label: 'PDF' },
]

function downloadBlob(filename: string, blob: Blob) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.rel = 'noopener'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function rowsToExcelXml(rows: TableRows): string {
  const body = rows
    .map((row) => {
      const cells = row
        .map((cell) => {
          if (typeof cell === 'number' && Number.isFinite(cell)) {
            return `<Cell><Data ss:Type="Number">${cell}</Data></Cell>`
          }
          const text = cell == null ? '' : String(cell)
          return `<Cell><Data ss:Type="String">${escapeXml(text)}</Data></Cell>`
        })
        .join('')
      return `<Row>${cells}</Row>`
    })
    .join('')

  return `<?xml version="1.0"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
 <Worksheet ss:Name="Reporte">
  <Table>
${body}
  </Table>
 </Worksheet>
</Workbook>`
}

function downloadExcel(filename: string, rows: TableRows) {
  const xml = rowsToExcelXml(rows)
  const blob = new Blob([xml], { type: 'application/vnd.ms-excel;charset=utf-8' })
  downloadBlob(filename.endsWith('.xls') ? filename : `${filename}.xls`, blob)
}

function downloadPdf(filename: string, title: string, rows: TableRows) {
  const wide = (rows[0]?.length ?? 0) > 6
  const doc = new jsPDF({
    orientation: wide ? 'landscape' : 'portrait',
    unit: 'pt',
    format: 'a4',
  })

  doc.setFontSize(13)
  doc.text(title, 40, 36)

  const normalized = rows.map((row) => row.map((cell) => (cell == null ? '' : String(cell))))
  const head = normalized[0] ? [normalized[0]] : [[]]
  const body = normalized.slice(1)

  autoTable(doc, {
    head,
    body,
    startY: 48,
    styles: {
      fontSize: 8,
      cellPadding: 4,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [14, 107, 82],
      textColor: 255,
    },
    alternateRowStyles: {
      fillColor: [245, 241, 231],
    },
  })

  doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`)
}

export function downloadTable(options: {
  basename: string
  title: string
  rows: TableRows
  format: ExportFormat
}) {
  const { basename, title, rows, format } = options
  if (format === 'csv') {
    downloadCsv(`${basename}.csv`, rowsToCsv(rows))
    return
  }
  if (format === 'excel') {
    downloadExcel(basename, rows)
    return
  }
  downloadPdf(basename, title, rows)
}

export { reportStamp }
