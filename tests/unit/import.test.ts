import { describe, it, expect } from 'vitest'
import { mapSheetRows, TEMPLATE_HEADERS } from '@/lib/students/import'

describe('mapSheetRows', () => {
  it('maps known headers (case/spacing-insensitive) to StudentRow fields', () => {
    const rows = mapSheetRows([
      { Name: 'Asha', 'Roll No': '12', 'Father Phone': '999', mother: '888', parent: 'P' },
    ])
    expect(rows[0]).toEqual({
      name: 'Asha', roll_no: '12', parent_name: 'P', father_phone: '999', mother_phone: '888',
    })
  })

  it('trims values and converts blanks to null (name stays a string)', () => {
    const rows = mapSheetRows([{ name: '  Ben  ', roll_no: '   ', father_phone: '' }])
    expect(rows[0]).toEqual({
      name: 'Ben', roll_no: null, parent_name: null, father_phone: null, mother_phone: null,
    })
  })

  it('ignores unknown columns', () => {
    const rows = mapSheetRows([{ name: 'Cy', nickname: 'CC' }])
    expect(rows[0]).toEqual({
      name: 'Cy', roll_no: null, parent_name: null, father_phone: null, mother_phone: null,
    })
  })

  it('exposes the canonical template headers', () => {
    expect(TEMPLATE_HEADERS).toEqual(['name', 'roll_no', 'parent_name', 'father_phone', 'mother_phone'])
  })
})
