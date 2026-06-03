import type { Db } from '@/db/types'

export type Settings = { institute_name: string; teacher_name: string }

export async function getSettings(db: Db): Promise<Settings> {
  const rows = await db.query<Settings>('select institute_name, teacher_name from settings where id = 1')
  return rows[0] ?? { institute_name: '', teacher_name: '' }
}

export async function saveSettings(db: Db, s: Settings): Promise<void> {
  await db.run(
    "update settings set institute_name = ?, teacher_name = ?, updated_at = datetime('now') where id = 1",
    [s.institute_name, s.teacher_name],
  )
}
