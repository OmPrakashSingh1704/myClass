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
async function loginViaOtp(page: any, email: string) {
  await page.goto('/login')
  await page.getByPlaceholder('you@example.com').fill(email)
  await page.getByRole('button', { name: 'Send code' }).click()
  await page.getByPlaceholder('6-digit code').fill(await latestOtp(email))
  await page.getByRole('button', { name: 'Verify' }).click()
}

test('admin provisions a student login; student signs in and sees their portal', async ({ page, context }) => {
  test.setTimeout(120_000)
  const adminEmail = `padmin_${Date.now()}@test.dev`
  const studentEmail = `pstud_${Date.now()}@test.dev`

  await loginViaOtp(page, adminEmail)
  await expect(page).toHaveURL(/\/onboarding/, { timeout: 15000 })
  await page.getByPlaceholder('Institute name').fill('Portal E2E')
  await page.getByRole('button', { name: /Create institute/ }).click()
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15000 })

  await page.goto('/dashboard/batches')
  await page.getByPlaceholder('Batch name').fill('Sec A')
  await page.getByRole('button', { name: 'Add batch' }).click()
  await page.getByRole('link', { name: /Sec A/ }).click()
  await page.getByPlaceholder('Student name').fill('Riya')
  await page.getByPlaceholder('Roll no').fill('1')
  await page.getByRole('button', { name: 'Add student' }).click()
  await expect(page.getByText('Riya')).toBeVisible({ timeout: 10000 })

  await page.goto('/dashboard/students')
  await expect(page.getByText('Riya')).toBeVisible({ timeout: 10000 })

  // Click "Add login" — retry to absorb hydration window
  await expect(async () => {
    await page.getByRole('button', { name: 'Add login' }).first().click()
    await expect(page.getByPlaceholder('email')).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 15000 })

  await page.getByPlaceholder('email').fill(studentEmail)
  await page.getByPlaceholder('name').fill('Riya')
  await page.getByRole('button', { name: 'Create' }).click()
  await expect(page.getByText(/Login created for/)).toBeVisible({ timeout: 15000 })

  // Switch identity to the student
  await context.clearCookies()
  await loginViaOtp(page, studentEmail)
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15000 })

  await page.goto('/dashboard/me/attendance')
  await expect(page.getByRole('heading', { name: /Attendance — Riya/ })).toBeVisible({ timeout: 10000 })

  // Student is NOT admin: /dashboard/students redirects away
  await page.goto('/dashboard/students')
  await expect(page).not.toHaveURL(/\/dashboard\/students/, { timeout: 10000 })

  await page.goto('/dashboard/me/fees')
  await expect(page.getByRole('heading', { name: /Fees — Riya/ })).toBeVisible({ timeout: 10000 })
  await expect(page.getByRole('button', { name: /Download report/ })).toBeVisible()
})
