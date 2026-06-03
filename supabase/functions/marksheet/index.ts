// Supabase Edge Function (Deno). Renders a student's marksheet PDF for an exam, authorized by RLS.
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { PDFDocument, StandardFonts, rgb } from 'npm:pdf-lib@1.17.1'

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type' }
const grade = (p: number | null) => p === null ? '—' : p >= 90 ? 'A' : p >= 75 ? 'B' : p >= 60 ? 'C' : p >= 40 ? 'D' : 'F'

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const authHeader = req.headers.get('Authorization') ?? ''
    const { exam_id, student_id } = await req.json()
    if (!exam_id || !student_id) return j({ error: 'exam_id and student_id required' }, 400)

    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } })

    const { data: exam } = await db.from('exams').select('id, name, exam_date').eq('id', exam_id).maybeSingle()
    const { data: student } = await db.from('students').select('id, name, roll_no, photo_path').eq('id', student_id).maybeSingle()
    if (!exam || !student) return j({ error: 'forbidden' }, 403)

    const { data: subs } = await db.from('exam_subjects')
      .select('id, name, max_marks, pass_marks, position').eq('exam_id', exam_id).order('position')
    const { data: marks } = await db.from('marks')
      .select('exam_subject_id, obtained_marks').eq('exam_id', exam_id).eq('student_id', student_id)

    const byId = new Map((marks ?? []).map((m: any) => [m.exam_subject_id, Number(m.obtained_marks)]))
    let totalMax = 0, totalObt = 0
    const rows = (subs ?? []).map((s: any) => {
      const obtained = byId.has(s.id) ? byId.get(s.id) : null
      totalMax += Number(s.max_marks); totalObt += obtained ?? 0
      return { name: s.name, max: Number(s.max_marks), pass: Number(s.pass_marks), obtained,
               passed: obtained !== null && obtained >= Number(s.pass_marks) }
    })
    const pct = totalMax === 0 ? null : Math.round((totalObt / totalMax) * 100)
    const result = pct === null ? '—' : pct >= 40 ? 'Pass' : 'Fail'

    const pdf = await PDFDocument.create()
    const page = pdf.addPage([595, 842])
    const font = await pdf.embedFont(StandardFonts.Helvetica)
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold)

    // Student photo (top-right), if present. Downloaded from the private bucket as the caller (RLS).
    // pdf-lib embeds PNG/JPG; webp or any failure falls back to a text-only sheet.
    const photoPath = (student as any).photo_path as string | null
    if (photoPath) {
      try {
        const { data: blob } = await db.storage.from('student-photos').download(photoPath)
        if (blob) {
          const bytes = new Uint8Array(await blob.arrayBuffer())
          const img = photoPath.toLowerCase().endsWith('.png')
            ? await pdf.embedPng(bytes)
            : await pdf.embedJpg(bytes)
          const dim = img.scaleToFit(90, 110)
          page.drawImage(img, { x: 595 - 50 - dim.width, y: 820 - dim.height, width: dim.width, height: dim.height })
        }
      } catch { /* ignore: render text-only marksheet */ }
    }

    let y = 800
    const line = (t: string, f = font, size = 11) => { page.drawText(t, { x: 50, y, size, font: f, color: rgb(0, 0, 0) }); y -= size + 8 }
    line('Marksheet', bold, 18)
    line(`${exam.name}${exam.exam_date ? ` (${exam.exam_date})` : ''}`)
    line(`Student: ${student.name}${student.roll_no ? ` (Roll ${student.roll_no})` : ''}`)
    y -= 6
    line('Subject            Obtained / Max     Result', bold)
    for (const r of rows) {
      line(`${r.name.padEnd(18)} ${(r.obtained ?? '-')} / ${r.max}          ${r.passed ? 'Pass' : 'Fail'}`)
    }
    y -= 6
    line(`Total: ${totalObt} / ${totalMax}    Percentage: ${pct === null ? '—' : pct + '%'}    Grade: ${grade(pct)}`, bold)
    line(`Result: ${result}`, bold)

    const bytes = await pdf.save()
    return new Response(bytes, { status: 200, headers: { ...cors, 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="marksheet-${student_id}.pdf"` } })
  } catch (e: any) { return j({ error: String(e?.message ?? e) }, 500) }
})
function j(b: unknown, s = 200) { return new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } }) }
