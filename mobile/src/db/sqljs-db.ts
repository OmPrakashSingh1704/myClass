import initSqlJs from 'sql.js'
import { createRequire } from 'node:module'
import type { Db } from './types'

/** In-memory sql.js-backed Db for Node unit tests (mirrors the Capacitor surface). */
export async function createSqlJsDb(): Promise<Db> {
  const require = createRequire(import.meta.url)
  const wasmPath = require.resolve('sql.js/dist/sql-wasm.wasm')
  const SQL = await initSqlJs({ locateFile: () => wasmPath })
  const sql = new SQL.Database()
  return {
    async exec(s: string) {
      sql.run(s)
    },
    async run(s: string, params: unknown[] = []) {
      sql.run(s, params as never[])
    },
    async query<T = Record<string, unknown>>(s: string, params: unknown[] = []) {
      const stmt = sql.prepare(s)
      stmt.bind(params as never[])
      const out: T[] = []
      while (stmt.step()) out.push(stmt.getAsObject() as T)
      stmt.free()
      return out
    },
  }
}
