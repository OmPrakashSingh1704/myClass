import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib'
import type { Db } from '@/db/types'
import { getExam, listExamSubjects, getMarks } from '@/repositories/exams'
import { buildMarksheet } from '@/lib/marksheet'
import { loadPhotoBytes } from '@/lib/photos'
import { getSettings } from '@/repositories/settings'

type StudentLite = { id: string; name: string; roll_no: string | null; photo_path: string | null }

/** Build a one-page marksheet PDF for a student and trigger a download. Client-side (pdf-lib). */
export async function downloadMarksheet(db: Db, examId: string, student: StudentLite): Promise<void> {
  const exam = await getExam(db, examId)
  const subjects = await listExamSubjects(db, examId)
  const marks = (await getMarks(db, examId)).filter((m) => m.student_id === student.id)
  const ms = buildMarksheet(
    subjects,
    marks.map((m) => ({ exam_subject_id: m.exam_subject_id, obtained_marks: m.obtained_marks })),
  )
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
        /* unembeddable image — text-only sheet */
      }
    }
  }

  line(settings.institute_name || 'MyClass', bold, 16)
  if (settings.teacher_name) line(settings.teacher_name)
  line('Marksheet', bold, 14)
  line(`${exam?.name ?? ''}${exam?.exam_date ? ` (${exam.exam_date})` : ''}`)
  line(`Student: ${student.name}${student.roll_no ? ` (Roll ${student.roll_no})` : ''}`)
  y -= 6
  line('Subject            Obtained / Max     Result', bold)
  for (const r of ms.rows) {
    line(`${r.name.padEnd(18)} ${r.obtained ?? '-'} / ${r.max}          ${r.passed ? 'Pass' : 'Fail'}`)
  }
  y -= 6
  line(`Total: ${ms.totalObtained} / ${ms.totalMax}    Percentage: ${ms.pct === null ? '—' : `${ms.pct}%`}    Grade: ${ms.grade}`, bold)
  line(`Result: ${ms.result}`, bold)

  const pdfBytes = await pdf.save()
  const blob = new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' })
  const href = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = href
  a.download = `marksheet-${student.name}.pdf`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(href)
}
