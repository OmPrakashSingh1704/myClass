'use server'
import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

export type ProvisionInput = { email: string; full_name: string; role: 'parent' | 'student'; student_id: string }

export async function provisionMember(input: ProvisionInput): Promise<{ ok: true; email: string }> {
  const caller = await requireProfile()
  if (caller.role !== 'admin') throw new Error('Forbidden: admin only')
  const email = input.email.trim().toLowerCase()
  if (!email) throw new Error('Email required')
  if (input.role !== 'parent' && input.role !== 'student') throw new Error('Invalid role')

  // Confirm the target student is in the caller's institute (RLS-scoped read).
  const rls = await createClient()
  const { data: student } = await rls.from('students')
    .select('id, profile_id').eq('id', input.student_id).maybeSingle()
  if (!student) throw new Error('Student not found in your institute')

  const admin = createAdminClient()

  // Find-or-create the auth user by email.
  let userId: string
  const created = await admin.auth.admin.createUser({ email, email_confirm: true })
  if (created.data?.user) {
    userId = created.data.user.id
  } else {
    // Exact lookup (service-role-only RPC) — avoids admin.listUsers()'s unfiltered 50-row page.
    const { data: foundId } = await admin.rpc('user_id_by_email', { p_email: email })
    if (!foundId) throw new Error(created.error?.message ?? 'Could not create or find user')
    userId = foundId as string
  }

  // Upsert profile; refuse to hijack a user already in another institute.
  const { data: existingProfile } = await admin.from('profiles')
    .select('institute_id, role').eq('id', userId).maybeSingle()
  if (existingProfile && existingProfile.institute_id !== caller.institute_id) {
    throw new Error('That email already belongs to another institute')
  }
  await admin.from('profiles').upsert({
    id: userId, institute_id: caller.institute_id, role: input.role, full_name: input.full_name || null,
  })

  // Link.
  if (input.role === 'student') {
    if (student.profile_id && student.profile_id !== userId) throw new Error('Student already has a login')
    const { error } = await admin.from('students').update({ profile_id: userId }).eq('id', input.student_id)
    if (error) throw new Error(error.message)
  } else {
    const { error } = await admin.from('parent_links')
      .upsert({ institute_id: caller.institute_id, parent_profile_id: userId, student_id: input.student_id },
              { onConflict: 'parent_profile_id,student_id' })
    if (error) throw new Error(error.message)
  }

  return { ok: true, email }
}
