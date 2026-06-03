export type SendResult = { id: string; status: number }

/** Given per-subscription send statuses, decide which to keep (sent) vs delete (dead: 404/410). Pure. */
export function partitionResults(results: SendResult[]): { sent: string[]; prune: string[] } {
  const sent: string[] = []
  const prune: string[] = []
  for (const r of results) {
    if (r.status === 404 || r.status === 410) prune.push(r.id)
    else sent.push(r.id)
  }
  return { sent, prune }
}
