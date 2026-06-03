// Supabase Edge Function (Deno). Renders a student's report PDF, authorized by RLS (reads as caller).
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { PDFDocument, StandardFonts, rgb } from 'npm:pdf-lib@1.17.1'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  try {
    const authHeader = req.headers.get('Authorization') ?? ''
    const { student_id } = await req.json()
    if (!student_id) return j({ error: 'student_id required' }, 400)

    const url = Deno.env.get('SUPABASE_URL')!
    const anon = Deno.env.get('SUPABASE_ANON_KEY')!
    const db = createClient(url, anon, { global: { headers: { Authorization: authHeader } } })

    const { data: student } = await db.from('students')
      .select('id, name, roll_no').eq('id', student_id).maybeSingle()
    if (!student) return j({ error: 'forbidden' }, 403)

    const { data: recs } = await db.from('attendance_records').select('status').eq('student_id', student_id)
    const { data: fees } = await db.from('fee_invoice_balances')
      .select('title, amount, paid, balance, status').eq('student_id', student_id)

    const present = (recs ?? []).filter((r: any) => r.status === 'present').length
    const absent = (recs ?? []).filter((r: any) => r.status === 'absent').length
    const late = (recs ?? []).filter((r: any) => r.status === 'late').length
    const marked = present + absent + late
    const pct = marked === 0 ? '-' : Math.round((present / marked) * 100) + '%'
    const totalBal = (fees ?? []).reduce((n: number, r: any) => n + Number(r.balance), 0)

    const pdf = await PDFDocument.create()
    const page = pdf.addPage([595, 842])
    const font = await pdf.embedFont(StandardFonts.Helvetica)
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
    let y = 800
    const line = (t: string, f = font, size = 11) => { page.drawText(t, { x: 50, y, size, font: f, color: rgb(0, 0, 0) }); y -= size + 8 }

    line('Student Report', bold, 18)
    line(`Student: ${student.name}${student.roll_no ? ` (Roll ${student.roll_no})` : ''}`)
    y -= 6
    line('Attendance', bold, 13)
    line(`Present: ${present}   Absent: ${absent}   Late: ${late}   % Present: ${pct}`)
    y -= 6
    line('Fees', bold, 13)
    for (const r of fees ?? []) {
      line(`${(r as any).title ?? 'Invoice'} - amount ${Number((r as any).amount).toFixed(2)}, paid ${Number((r as any).paid).toFixed(2)}, balance ${Number((r as any).balance).toFixed(2)} (${(r as any).status})`)
    }
    line(`Total outstanding: ${totalBal.toFixed(2)}`, bold)

    const bytes = await pdf.save()
    return new Response(bytes, {
      status: 200,
      headers: { ...cors, 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="report-${student_id}.pdf"` },
    })
  } catch (e: any) {
    return j({ error: String(e?.message ?? e) }, 500)
  }
})

function j(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
}
