import { redirect } from 'next/navigation'
import { requireProfile } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { formatMoney } from '@/lib/fees/status'
import { PlanForm } from './plan-form'
import { GenerateForm } from './generate-form'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'

export default async function FeesPage() {
  const profile = await requireProfile()
  if (profile.role !== 'admin') redirect('/dashboard')
  const supabase = await createClient()
  const { data: plans } = await supabase.from('fee_plans').select('id, name, amount, period').order('created_at')
  const { data: batches } = await supabase.from('batches').select('id, name').order('name')

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Fees</h1>
        <p className="text-sm text-muted-foreground">Manage fee plans and generate invoices for batches.</p>
      </div>

      {/* Plans section */}
      <Card>
        <CardHeader>
          <CardTitle>Plans</CardTitle>
          <CardDescription>Add and view fee plans.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <PlanForm />
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Amount (₹)</TableHead>
                <TableHead>Period</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(plans ?? []).map((p) => (
                <TableRow key={p.id}>
                  <TableCell>{p.name}</TableCell>
                  <TableCell>₹{formatMoney(Number(p.amount))}</TableCell>
                  <TableCell>{p.period}</TableCell>
                </TableRow>
              ))}
              {(plans ?? []).length === 0 && (
                <TableRow>
                  <TableCell colSpan={3} className="text-center text-muted-foreground">
                    No plans yet.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* Generate invoices section */}
      <Card>
        <CardHeader>
          <CardTitle>Generate invoices</CardTitle>
          <CardDescription>Create invoices for all students in a batch based on a fee plan.</CardDescription>
        </CardHeader>
        <CardContent className="pt-2">
          <GenerateForm plans={plans ?? []} batches={batches ?? []} />
        </CardContent>
      </Card>
    </section>
  )
}
