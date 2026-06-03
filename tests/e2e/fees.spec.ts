import { test, expect } from '@playwright/test'

const MAILPIT = 'http://127.0.0.1:54324'
async function latestOtp(email: string): Promise<string> {
  for (let i = 0; i < 20; i++) {
    const list = await fetch(`${MAILPIT}/api/v1/messages?limit=50`).then((r) => r.json())
    const msg = (list.messages ?? []).find((m: any) =>
      (m.To ?? []).some((t: any) => t.Address?.toLowerCase() === email.toLowerCase()))
    if (msg) {
      const full = await fetch(`${MAILPIT}/api/v1/message/${msg.ID}`).then((r) => r.json())
      const m = `${full.Text ?? ''} ${full.HTML ?? ''}`.match(/\b(\d{6})\b/)
      if (m) return m[1]
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error('OTP not found')
}

test('admin: plan -> generate invoices -> partial pay -> pay rest -> receipt', async ({ page }) => {
  test.setTimeout(90_000)
  const email = `fees_${Date.now()}@test.dev`
  await page.goto('/login')
  await page.getByPlaceholder('you@example.com').fill(email)
  await page.getByRole('button', { name: 'Send code' }).click()
  await page.getByPlaceholder('6-digit code').fill(await latestOtp(email))
  await page.getByRole('button', { name: 'Verify' }).click()
  await expect(page).toHaveURL(/\/onboarding/, { timeout: 15000 })
  await page.getByPlaceholder('Institute name').fill('Fees E2E')
  await page.getByRole('button', { name: /Create institute/ }).click()
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15000 })

  // Create batch + student
  await page.goto('/dashboard/batches')
  await page.getByPlaceholder('Batch name').fill('Bio A')
  await page.getByRole('button', { name: 'Add batch' }).click()
  await page.getByRole('link', { name: /Bio A/ }).click()
  await page.getByPlaceholder('Student name').fill('Asha')
  await page.getByPlaceholder('Roll no').fill('1')
  await page.getByRole('button', { name: 'Add student' }).click()
  await expect(page.getByText('Asha')).toBeVisible({ timeout: 10000 })

  // Create a fee plan
  await page.goto('/dashboard/fees')
  await page.getByPlaceholder('Plan name').fill('Monthly')
  await page.getByPlaceholder('Amount').fill('1000')
  await page.getByRole('button', { name: 'Add plan' }).click()
  // Plan list renders a <li>: "Monthly · ₹1000.00 · monthly"
  await expect(page.locator('li').filter({ hasText: /Monthly.*1000/ })).toBeVisible({ timeout: 10000 })

  // Generate invoices for the batch
  // The GenerateForm is the second form on the page (PlanForm is the first).
  // Its selects are: plan (options: "Plan…", "Monthly") and batch (options: "Batch…", "Bio A").
  const generateForm = page.locator('form').nth(1)
  await generateForm.locator('select').first().selectOption({ label: 'Monthly' })
  await generateForm.locator('select').nth(1).selectOption({ label: 'Bio A' })
  await page.getByPlaceholder('Period (e.g. 2026-06)').fill('2026-06')
  await page.getByRole('button', { name: 'Generate invoices' }).click()
  await expect(page.getByText(/Generated 1/)).toBeVisible({ timeout: 10000 })

  // Batch fees, record a partial payment
  await page.goto('/dashboard/batches')
  await page.getByRole('link', { name: /Bio A/ }).click()
  await page.getByRole('link', { name: 'Fees →' }).click()
  await expect(page.getByText('Asha')).toBeVisible({ timeout: 10000 })

  // Click "Record payment" and verify the form appears (retry to absorb hydration)
  await expect(async () => {
    await page.getByRole('button', { name: 'Record payment' }).click()
    await expect(page.locator('form input[type=number]')).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 15000 })

  await page.locator('form input[type=number]').fill('400')
  await page.getByRole('button', { name: 'Save payment' }).click()
  await expect(page.getByText(/Recorded\. Receipt R-/)).toBeVisible({ timeout: 10000 })
  // Wait for router.refresh() to update the table rows with the new status
  await expect(page.getByText('partial')).toBeVisible({ timeout: 10000 })

  // Pay the remainder — the "Record payment" button reappears after refresh (status is partial)
  await expect(async () => {
    await page.getByRole('button', { name: 'Record payment' }).click()
    await expect(page.locator('form input[type=number]')).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 15000 })

  await page.locator('form input[type=number]').fill('600')
  await page.getByRole('button', { name: 'Save payment' }).click()
  await expect(page.getByText(/Recorded\. Receipt R-/)).toBeVisible({ timeout: 10000 })
  // After full payment status becomes "paid"
  await expect(page.getByText('paid', { exact: true })).toBeVisible({ timeout: 10000 })
})
