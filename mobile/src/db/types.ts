/** Minimal async DB interface so repositories are testable in Node (sql.js) and run on-device
 *  (Capacitor SQLite) and in the browser (jeep-sqlite) behind the same surface. */
export interface Db {
  /** Run one or more statements with no parameters (used for migrations). */
  exec(sql: string): Promise<void>
  /** Run a single parameterised statement (insert/update/delete). */
  run(sql: string, params?: unknown[]): Promise<void>
  /** Run a parameterised query and return rows as objects. */
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>
}
