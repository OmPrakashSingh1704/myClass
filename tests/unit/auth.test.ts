import { describe, it, expect } from 'vitest'
import { assertRole, type Profile } from '@/lib/auth'

const profile = (role: Profile['role']): Profile =>
  ({ id: 'u1', institute_id: 'i1', role, full_name: null, phone: null })

describe('assertRole', () => {
  it('passes when role is allowed', () => {
    expect(() => assertRole(profile('admin'), ['admin'])).not.toThrow()
  })
  it('throws when role is not allowed', () => {
    expect(() => assertRole(profile('parent'), ['admin', 'teacher']))
      .toThrowError(/forbidden/i)
  })
  it('throws when profile is null', () => {
    expect(() => assertRole(null, ['admin'])).toThrowError(/unauthenticated/i)
  })
})
