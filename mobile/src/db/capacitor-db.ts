import { CapacitorSQLite, SQLiteConnection } from '@capacitor-community/sqlite'
import type { SQLiteDBConnection } from '@capacitor-community/sqlite'
import { Capacitor } from '@capacitor/core'
import type { Db } from './types'

const DB_NAME = 'myclass'

/** Open (or reuse) the on-device SQLite DB and return the shared Db surface.
 *  Web: backed by jeep-sqlite + IndexedDB; mutations are persisted via saveToStore.
 *  Native: a real SQLite file (auto-persisted). */
export async function openDb(): Promise<Db> {
  const sqlite = new SQLiteConnection(CapacitorSQLite)
  const isWeb = Capacitor.getPlatform() === 'web'

  if (isWeb) {
    const existing = document.querySelector('jeep-sqlite')
    const jeepEl = existing ?? document.createElement('jeep-sqlite')
    if (!jeepEl.isConnected) document.body.appendChild(jeepEl)
    await customElements.whenDefined('jeep-sqlite')
    await sqlite.initWebStore()
  }

  const isConn = (await sqlite.isConnection(DB_NAME, false)).result
  const conn: SQLiteDBConnection = isConn
    ? await sqlite.retrieveConnection(DB_NAME, false)
    : await sqlite.createConnection(DB_NAME, false, 'no-encryption', 1, false)
  await conn.open()
  await conn.execute('PRAGMA foreign_keys = ON;')

  const persist = async () => {
    if (isWeb) await sqlite.saveToStore(DB_NAME)
  }

  return {
    async exec(sql) {
      await conn.execute(sql)
      await persist()
    },
    async run(sql, params = []) {
      await conn.run(sql, params as never[])
      await persist()
    },
    async query<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
      const res = await conn.query(sql, params as never[])
      return (res.values ?? []) as T[]
    },
  }
}
