import type { Db } from '@/db/types'

export type Settings = { institute_name: string; teacher_name: string; country_code: string }

export async function getSettings(db: Db): Promise<Settings> {
  const rows = await db.query<Settings>(
    'select institute_name, teacher_name, country_code from settings where id = 1',
  )
  return rows[0] ?? { institute_name: '', teacher_name: '', country_code: '91' }
}

export async function saveSettings(db: Db, s: Settings): Promise<void> {
  await db.run(
    "update settings set institute_name = ?, teacher_name = ?, country_code = ?, updated_at = datetime('now') where id = 1",
    [s.institute_name, s.teacher_name, s.country_code],
  )
}
