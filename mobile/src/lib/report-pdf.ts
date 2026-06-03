import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib'
import type { Db } from '@/db/types'
import { getStudentReport } from '@/repositories/reports'
import { getSettings } from '@/repositories/settings'
import { loadPhotoBytes } from '@/lib/photos'

type StudentLite = { id: string; name: string; roll_no: string | null; photo_path: string | null }

/** Build a one-page student report PDF (attendance summary + fee ledger) and download it. */
export async function downloadReport(db: Db, student: StudentLite): Promise<void> {
  const data = await getStudentReport(db, student.id)
  const settings = await getSettings(db)

  const pdf = await PDFDocument.create()
  const page = pdf.addPage([595, 842])
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  let y = 800
  const line = (t: string, f: PDFFont = font, size = 11) => {
    page.drawText(t, { x: 50, y, size, font: f, color: rgb(0, 0, 0) })
    y -= size + 8
  }

  if (student.photo_path) {
    const bytes = await loadPhotoBytes(student.photo_path)
    if (bytes) {
      try {
        const img = await pdf.embedJpg(bytes)
        const dim = img.scaleToFit(90, 110)
        page.drawImage(img, { x: 595 - 50 - dim.width, y: 820 - dim.height, width: dim.width, height: dim.height })
      } catch {
        /* text-only */
      }
    }
  }

  line(settings.institute_name || 'MyClass', bold, 16)
  if (settings.teacher_name) line(settings.teacher_name)
  line('Student report', bold, 14)
  line(`Student: ${student.name}${student.roll_no ? ` (Roll ${student.roll_no})` : ''}`)
  y -= 6

  const at = data.attendance
  line('Attendance', bold, 12)
  line(`Present ${at.present}   Absent ${at.absent}   Late ${at.late}   Marked ${at.marked}   % Present ${at.pctPresent === null ? '—' : `${at.pctPresent}%`}`)
  y -= 6

  line('Fees', bold, 12)
  line(`${'Invoice'.padEnd(20)} ${'Amount'.padStart(9)} ${'Paid'.padStart(9)} ${'Balance'.padStart(9)}`, bold)
  for (const f of data.fees) {
    line(`${(f.title ?? '—').slice(0, 20).padEnd(20)} ${f.amount.toFixed(2).padStart(9)} ${f.paid.toFixed(2).padStart(9)} ${f.balance.toFixed(2).padStart(9)}`)
  }
  if (data.fees.length === 0) line('(no invoices)')
  y -= 4
  line(`${'Total'.padEnd(20)} ${data.feeTotals.amount.toFixed(2).padStart(9)} ${data.feeTotals.paid.toFixed(2).padStart(9)} ${data.feeTotals.balance.toFixed(2).padStart(9)}`, bold)

  const pdfBytes = await pdf.save()
  const blob = new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' })
  const href = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = href
  a.download = `report-${student.name}.pdf`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(href)
}
