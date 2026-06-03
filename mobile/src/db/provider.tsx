import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Db } from './types'
import { openDb } from './capacitor-db'
import { migrate } from './migrate'

const DbContext = createContext<Db | null>(null)

export function useDb(): Db {
  const db = useContext(DbContext)
  if (!db) throw new Error('Db not ready')
  return db
}

/** Opens the on-device DB + runs migrations once, then renders children. */
export function DbProvider({ children }: { children: ReactNode }) {
  const [db, setDb] = useState<Db | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    openDb()
      .then(async (d) => {
        await migrate(d)
        if (active) setDb(d)
      })
      .catch((e) => active && setError(String(e?.message ?? e)))
    return () => {
      active = false
    }
  }, [])

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center p-8">
        <p className="rounded-md bg-destructive/10 px-4 py-3 text-sm text-destructive">
          Database error: {error}
        </p>
      </div>
    )
  }
  if (!db) {
    return (
      <div className="flex min-h-screen items-center justify-center p-8 text-sm text-muted-foreground">
        Loading…
      </div>
    )
  }
  return <DbContext.Provider value={db}>{children}</DbContext.Provider>
}
