import { describe, it, expect } from 'vitest'
import { createSqlJsDb } from '@/db/sqljs-db'
import { migrate } from '@/db/migrate'
import type { Db } from '@/db/types'
import { createBatch } from './batches'
import { addStudent } from './students'
import { saveAttendance, getAttendance, listSessions, listRecords } from './attendance'
import { buildConsolidated } from '@/lib/attendance'

async function setup(): Promise<{ db: Db; batch: string; s1: string; s2: string }> {
  const db = await createSqlJsDb()
  await migrate(db)
  const batch = await createBatch(db, { name: 'X' })
  const blank = { parent_name: null, father_phone: null, mother_phone: null, photo_path: null }
  const s1 = await addStudent(db, batch, { name: 'A', roll_no: '1', ...blank })
  const s2 = await addStudent(db, batch, { name: 'B', roll_no: '2', ...blank })
  return { db, batch, s1, s2 }
}

describe('attendance repo', () => {
  it('saves + reads marks for a date, then clears one', async () => {
    const { db, batch, s1, s2 } = await setup()
    const r = await saveAttendance(db, batch, '2026-06-04', { [s1]: 'present', [s2]: 'absent' })
    expect(r).toEqual({ marked: 2, cleared: 0 })
    expect(await getAttendance(db, batch, '2026-06-04')).toEqual({ [s1]: 'present', [s2]: 'absent' })

    // one session row exists for the (batch, date)
    expect(await listSessions(db, batch)).toHaveLength(1)

    // clear s1, change s2 to late
    const r2 = await saveAttendance(db, batch, '2026-06-04', { [s1]: null, [s2]: 'late' })
    expect(r2).toEqual({ marked: 1, cleared: 1 })
    expect(await getAttendance(db, batch, '2026-06-04')).toEqual({ [s2]: 'late' })
  })

  it('ignores students not enrolled in the batch', async () => {
    const { db, batch, s1 } = await setup()
    const r = await saveAttendance(db, batch, '2026-06-04', { [s1]: 'present', 'ghost-id': 'present' })
    expect(r.marked).toBe(1)
    expect(Object.keys(await getAttendance(db, batch, '2026-06-04'))).toEqual([s1])
  })

  it('feeds buildConsolidated correctly across sessions', async () => {
    const { db, batch, s1, s2 } = await setup()
    await saveAttendance(db, batch, '2026-06-01', { [s1]: 'present', [s2]: 'absent' })
    await saveAttendance(db, batch, '2026-06-02', { [s1]: 'present', [s2]: 'late' })
    const rows = buildConsolidated(await listSessions(db, batch), await listRecords(db, batch), [
      { id: s1, name: 'A' }, { id: s2, name: 'B' },
    ])
    const a = rows.find((x) => x.id === s1)!
    const b = rows.find((x) => x.id === s2)!
    expect(a).toMatchObject({ present: 2, absent: 0, late: 0, marked: 2, pctPresent: 100 })
    expect(b).toMatchObject({ present: 0, absent: 1, late: 1, marked: 2, pctPresent: 0 })
  })
})
