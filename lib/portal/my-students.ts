import { createClient } from '@/lib/supabase/server'

export type MyStudent = { id: string; name: string; roll_no: string | null; photo_path: string | null }

/** Students the current portal user may view (RLS-scoped: student=self, parent=linked children). */
export async function resolveMyStudents(): Promise<MyStudent[]> {
  const supabase = await createClient()
  const { data } = await supabase.from('students').select('id, name, roll_no, photo_path').order('name')
  return (data ?? []) as MyStudent[]
}

/** Mint a short-lived signed URL for a student photo in the private bucket (RLS-scoped). */
export async function signedPhotoUrl(path: string | null): Promise<string | null> {
  if (!path) return null
  const supabase = await createClient()
  const { data } = await supabase.storage.from('student-photos').createSignedUrl(path, 3600)
  return data?.signedUrl ?? null
}
