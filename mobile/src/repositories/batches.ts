import type { Db } from '@/db/types'
import { newId } from '@/db/id'

export type Batch = {
  id: string
  name: string
  subject: string | null
  schedule: string | null
  created_at: string
}

export type BatchInput = { name: string; subject?: string | null; schedule?: string | null }

const norm = (s: string | null | undefined): string | null => {
  const t = (s ?? '').trim()
  return t === '' ? null : t
}

export async function listBatches(db: Db): Promise<Batch[]> {
  return db.query<Batch>('select id, name, subject, schedule, created_at from batches order by name')
}

export async function getBatch(db: Db, id: string): Promise<Batch | null> {
  const rows = await db.query<Batch>(
    'select id, name, subject, schedule, created_at from batches where id = ?',
    [id],
  )
  return rows[0] ?? null
}

export async function createBatch(db: Db, input: BatchInput): Promise<string> {
  const id = newId()
  await db.run('insert into batches (id, name, subject, schedule) values (?, ?, ?, ?)', [
    id,
    input.name.trim(),
    norm(input.subject),
    norm(input.schedule),
  ])
  return id
}

export async function updateBatch(db: Db, id: string, input: BatchInput): Promise<void> {
  await db.run('update batches set name = ?, subject = ?, schedule = ? where id = ?', [
    input.name.trim(),
    norm(input.subject),
    norm(input.schedule),
    id,
  ])
}

export async function deleteBatch(db: Db, id: string): Promise<void> {
  await db.run('delete from batches where id = ?', [id])
}
