import { useEffect, useState, type FormEvent } from 'react'
import { useDb } from '@/db/provider'
import { getSettings, saveSettings } from '@/repositories/settings'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Card, CardContent } from '@/components/ui/card'

export function Settings() {
  const db = useDb()
  const [institute, setInstitute] = useState('')
  const [teacher, setTeacher] = useState('')
  const [countryCode, setCountryCode] = useState('91')
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    getSettings(db).then((s) => {
      setInstitute(s.institute_name)
      setTeacher(s.teacher_name)
      setCountryCode(s.country_code)
    })
  }, [db])

  async function save(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    await saveSettings(db, {
      institute_name: institute.trim(),
      teacher_name: teacher.trim(),
      country_code: countryCode.replace(/\D/g, '') || '91',
    })
    setBusy(false)
    setMsg('Saved.')
  }

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="text-sm text-muted-foreground">Shown on report &amp; marksheet headers.</p>
      </div>
      <Card>
        <CardContent className="pt-6">
          <form onSubmit={save} className="flex max-w-md flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="institute">Institute name</Label>
              <Input id="institute" value={institute} onChange={(e) => setInstitute(e.target.value)} placeholder="e.g. Acme Coaching" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="teacher">Your name</Label>
              <Input id="teacher" value={teacher} onChange={(e) => setTeacher(e.target.value)} placeholder="e.g. Asha Sharma" />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="cc">WhatsApp country code</Label>
              <Input id="cc" inputMode="numeric" className="w-32" value={countryCode} onChange={(e) => setCountryCode(e.target.value)} placeholder="91" />
              <span className="text-xs text-muted-foreground">Digits only (e.g. 91 for India). Added to local numbers when messaging on WhatsApp.</span>
            </div>
            <div className="flex items-center gap-3">
              <Button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save'}</Button>
              {msg && <span className="text-sm text-emerald-600">{msg}</span>}
            </div>
          </form>
        </CardContent>
      </Card>
    </section>
  )
}
