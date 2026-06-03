import { describe, it, expect } from 'vitest'
import { createSqlJsDb } from '@/db/sqljs-db'
import { migrate } from '@/db/migrate'
import type { Db } from '@/db/types'
import { createBatch, listBatches, updateBatch, deleteBatch } from './batches'
import { addStudent, listStudentsInBatch, removeFromBatch, importStudents } from './students'

async function freshDb(): Promise<Db> {
  const db = await createSqlJsDb()
  await migrate(db)
  return db
}

describe('batches repo', () => {
  it('creates, lists, updates, deletes', async () => {
    const db = await freshDb()
    const id = await createBatch(db, { name: 'Grade 5', subject: 'Maths' })
    let all = await listBatches(db)
    expect(all).toHaveLength(1)
    expect(all[0]).toMatchObject({ name: 'Grade 5', subject: 'Maths', schedule: null })
    await updateBatch(db, id, { name: 'Grade 6' })
    all = await listBatches(db)
    expect(all[0].name).toBe('Grade 6')
    await deleteBatch(db, id)
    expect(await listBatches(db)).toHaveLength(0)
  })
})

describe('students repo', () => {
  it('adds + lists students in a batch, then removes the enrolment', async () => {
    const db = await freshDb()
    const b = await createBatch(db, { name: 'X' })
    await addStudent(db, b, {
      name: 'Aarav', roll_no: '1', parent_name: null, father_phone: '123', mother_phone: null, photo_path: null,
    })
    const list = await listStudentsInBatch(db, b)
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ name: 'Aarav', roll_no: '1', father_phone: '123' })
    await removeFromBatch(db, list[0].id, b)
    expect(await listStudentsInBatch(db, b)).toHaveLength(0)
  })

  it('import upserts by roll_no, enrols, and is idempotent (coalesce keeps existing fields)', async () => {
    const db = await freshDb()
    const b = await createBatch(db, { name: 'X' })
    const r1 = await importStudents(db, b, [
      { name: 'Aarav', roll_no: '1', parent_name: 'P1', father_phone: null, mother_phone: null, photo_path: null },
      { name: 'Bina', roll_no: '2', parent_name: null, father_phone: null, mother_phone: null, photo_path: null },
      { name: '', roll_no: '3', parent_name: null, father_phone: null, mother_phone: null, photo_path: null },
    ])
    expect(r1).toEqual({ created: 2, updated: 0, enrolled: 2, skipped: 1 })
    expect(await listStudentsInBatch(db, b)).toHaveLength(2)

    const r2 = await importStudents(db, b, [
      { name: 'Aarav K', roll_no: '1', parent_name: null, father_phone: '999', mother_phone: null, photo_path: null },
    ])
    expect(r2).toEqual({ created: 0, updated: 1, enrolled: 0, skipped: 0 })
    const aarav = (await listStudentsInBatch(db, b)).find((s) => s.roll_no === '1')!
    expect(aarav.name).toBe('Aarav K')
    expect(aarav.parent_name).toBe('P1') // coalesce kept it
    expect(aarav.father_phone).toBe('999') // updated
  })
})
