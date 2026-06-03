import { describe, it, expect } from 'vitest'
import { urlBase64ToUint8Array } from '@/lib/push/vapid'
import { partitionResults } from '@/lib/push/results'

describe('urlBase64ToUint8Array', () => {
  it('decodes a url-safe base64 VAPID key to bytes', () => {
    expect(Array.from(urlBase64ToUint8Array('AQID'))).toEqual([1, 2, 3])
  })
  it('handles url-safe chars (- _) and missing padding', () => {
    expect(Array.from(urlBase64ToUint8Array('-_8'))).toEqual([251, 255])
  })
})

describe('partitionResults', () => {
  it('splits endpoints into sent vs prune by status', () => {
    const r = partitionResults([
      { id: 's1', status: 201 }, { id: 's2', status: 404 },
      { id: 's3', status: 410 }, { id: 's4', status: 500 },
    ])
    expect(r.sent).toEqual(['s1', 's4'])
    expect(r.prune).toEqual(['s2', 's3'])
  })
})
