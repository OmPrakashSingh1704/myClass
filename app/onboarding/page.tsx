import { redirect } from 'next/navigation'
import { Building2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/server'
import { getSessionProfile } from '@/lib/auth'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { OnboardingForm } from './onboarding-form'

export default async function OnboardingPage() {
  // Guard: must be signed in; if a profile already exists, onboarding is done.
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const profile = await getSessionProfile()
  if (profile) redirect('/dashboard')

  return (
    <main className="flex min-h-screen items-center justify-center bg-muted/30 p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <div className="flex size-12 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm">
            <Building2 className="size-6" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight">Welcome to MyClass</h1>
          <p className="text-sm text-muted-foreground">One last step to get set up.</p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Create your institute</CardTitle>
            <CardDescription>
              This is your coaching’s workspace — you can invite teachers, parents and students later.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <OnboardingForm />
          </CardContent>
        </Card>
      </div>
    </main>
  )
}
