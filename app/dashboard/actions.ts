'use server'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'

/** Sign the current user out (clears the Supabase auth cookies) and send them to /login. */
export async function signOut() {
  const supabase = await createClient()
  await supabase.auth.signOut()
  redirect('/login')
}
