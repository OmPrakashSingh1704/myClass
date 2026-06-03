import { describe, it, expect } from 'vitest'
import { createSqlJsDb } from './sqljs-db'
import { migrate } from './migrate'
import { MIGRATIONS } from './schema'
import { getSettings, saveSettings } from '@/repositories/settings'

describe('migrate', () => {
  it('creates the schema, seeds settings, and is idempotent', async () => {
    const db = await createSqlJsDb()
    await migrate(db)
    await migrate(db) // running again must be a no-op (no throw, no duplicate)

    const tables = await db.query<{ name: string }>(
      "select name from sqlite_master where type='table' order by name",
    )
    const names = tables.map((t) => t.name)
    for (const t of ['batches', 'students', 'enrollments', 'fee_invoices', 'fee_payments', 'exams', 'marks']) {
      expect(names).toContain(t)
    }

    expect(await getSettings(db)).toEqual({ institute_name: '', teacher_name: '', country_code: '91' })
    await saveSettings(db, { institute_name: 'Acme Coaching', teacher_name: 'Asha', country_code: '1' })
    expect(await getSettings(db)).toEqual({ institute_name: 'Acme Coaching', teacher_name: 'Asha', country_code: '1' })

    const ver = await db.query<{ version: number }>('select max(version) as version from schema_version')
    expect(ver[0].version).toBe(Math.max(...MIGRATIONS.map((m) => m.version)))
  })
})
