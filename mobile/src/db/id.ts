/** Client-side UUID for primary keys (offline — no server to allocate ids). */
export const newId = (): string => crypto.randomUUID()
