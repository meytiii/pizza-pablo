import type { CsvExportFile } from '~/types'

export function downloadCsvFile(file: CsvExportFile): void {
  // `Response.text()` performs a UTF-8 decode that drops the leading BOM the
  // backend adds for Excel. Re-add it so downloaded files keep Excel-friendly
  // Persian text.
  const content = file.content.startsWith('\uFEFF')
    ? file.content
    : `\uFEFF${file.content}`
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = file.filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}
