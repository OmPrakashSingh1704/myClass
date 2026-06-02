import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

export type Role = 'admin' | 'teacher' | 'parent' | 'student'

export type Profile = {
  id: string
  institute_id: string
  role: Role
  full_name: string | null
  phone: string | null
}

/** Pure guard — no I/O, fully unit-testable. */
export function assertRole(profile: Profile | null, allowed: Role[]): asserts profile is Profile {
  if (!profile) throw new Error('unauthenticated')
  if (!allowed.includes(profile.role)) throw new Error('forbidden')
}

/** Fetch the current user's profile (RLS-scoped). Null if no session/profile. */
export async function getSessionProfile(): Promise<Profile | null> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data } = await supabase
    .from('profiles')
    .select('id, institute_id, role, full_name, phone')
    .eq('id', user.id)
    .maybeSingle()
  return (data as Profile) ?? null
}

/** Server-component guard: redirect unauthenticated -> /login, profileless -> /onboarding. */
export async function requireProfile(): Promise<Profile> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const profile = await getSessionProfile()
  if (!profile) redirect('/onboarding')
  return profile
}
