import type { Db } from './types'
import { MIGRATIONS } from './schema'

/** Apply any migrations newer than the recorded schema version. Idempotent. */
export async function migrate(db: Db): Promise<void> {
  await db.exec('create table if not exists schema_version (version integer not null)')
  const rows = await db.query<{ version: number }>(
    'select version from schema_version order by version desc limit 1',
  )
  const current = rows[0]?.version ?? 0
  for (const m of MIGRATIONS) {
    if (m.version > current) {
      for (const stmt of m.statements) await db.exec(stmt)
      await db.run('insert into schema_version (version) values (?)', [m.version])
    }
  }
}
