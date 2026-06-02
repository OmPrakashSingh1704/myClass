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

async function signUpAndOnboard(page: any, email: string) {
  await page.goto('/login')
  await page.getByPlaceholder('you@example.com').fill(email)
  await page.getByRole('button', { name: 'Send code' }).click()
  const otp = await latestOtp(email)
  await page.getByPlaceholder('6-digit code').fill(otp)
  await page.getByRole('button', { name: 'Verify' }).click()
  await expect(page).toHaveURL(/\/onboarding/, { timeout: 15000 })
  await page.getByPlaceholder('Institute name').fill('Roster E2E Institute')
  await page.getByRole('button', { name: /Create institute/ }).click()
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15000 })
}

test('admin creates a batch, adds students, imports a CSV (idempotent)', async ({ page }) => {
  await signUpAndOnboard(page, `roster_${Date.now()}@test.dev`)

  // Navigate to batches page and create a batch
  await page.goto('/dashboard/batches')
  await page.getByPlaceholder('Batch name').fill('Physics A')
  await page.getByRole('button', { name: 'Add batch' }).click()
  await expect(page.getByRole('link', { name: /Physics A/ })).toBeVisible({ timeout: 10000 })

  // Navigate into the batch roster page
  await page.getByRole('link', { name: /Physics A/ }).click()
  await expect(page).toHaveURL(/\/dashboard\/batches\//, { timeout: 10000 })

  // Add a student manually
  await page.getByPlaceholder('Student name').fill('Manual Student')
  await page.getByPlaceholder('Roll no').fill('100')
  await page.getByRole('button', { name: 'Add student' }).click()
  // The roster uses plain <td> elements; use getByText to match cell content
  await expect(page.getByText('Manual Student')).toBeVisible({ timeout: 10000 })

  // Import a CSV — file input is hidden but setInputFiles works on hidden inputs in Playwright
  const csv = 'name,roll_no,father_phone\nAsha,1,111\nBen,2,222\n'
  await page.setInputFiles('input[type=file]', {
    name: 'class.csv', mimeType: 'text/csv', buffer: Buffer.from(csv),
  })
  // Status message format from roster.tsx:
  // `Imported: ${r.created} created, ${r.updated} updated, ${r.enrolled} newly enrolled, ${r.skipped.length} skipped.`
  await expect(page.getByText(/Imported: 2 created/)).toBeVisible({ timeout: 10000 })
  await expect(page.getByText('Asha')).toBeVisible()
  await expect(page.getByText('Ben')).toBeVisible()

  // Re-import the same CSV — should be idempotent (0 created, students updated/skipped)
  await page.setInputFiles('input[type=file]', {
    name: 'class.csv', mimeType: 'text/csv', buffer: Buffer.from(csv),
  })
  await expect(page.getByText(/2 updated/)).toBeVisible({ timeout: 10000 })
  // Asha should appear exactly once in the roster (no duplicates)
  await expect(page.getByText('Asha')).toHaveCount(1)
})
