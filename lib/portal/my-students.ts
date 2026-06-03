import { createClient } from '@/lib/supabase/server'

export type MyStudent = { id: string; name: string; roll_no: string | null }

/** Students the current portal user may view (RLS-scoped: student=self, parent=linked children). */
export async function resolveMyStudents(): Promise<MyStudent[]> {
  const supabase = await createClient()
  const { data } = await supabase.from('students').select('id, name, roll_no').order('name')
  return (data ?? []) as MyStudent[]
}
