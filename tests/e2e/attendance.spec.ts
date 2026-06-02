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

test('admin takes attendance, it persists, consolidated reflects it', async ({ page }) => {
  test.setTimeout(90_000)
  const email = `att_${Date.now()}@test.dev`
  await page.goto('/login')
  await page.getByPlaceholder('you@example.com').fill(email)
  await page.getByRole('button', { name: 'Send code' }).click()
  await page.getByPlaceholder('6-digit code').fill(await latestOtp(email))
  await page.getByRole('button', { name: 'Verify' }).click()
  await expect(page).toHaveURL(/\/onboarding/, { timeout: 15000 })
  await page.getByPlaceholder('Institute name').fill('Attendance E2E')
  await page.getByRole('button', { name: /Create institute/ }).click()
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15000 })

  // Create batch + add a student
  await page.goto('/dashboard/batches')
  await page.getByPlaceholder('Batch name').fill('Chem A')
  await page.getByRole('button', { name: 'Add batch' }).click()
  await page.getByRole('link', { name: /Chem A/ }).click()
  await page.getByPlaceholder('Student name').fill('Asha')
  await page.getByPlaceholder('Roll no').fill('1')
  await page.getByRole('button', { name: 'Add student' }).click()
  await expect(page.getByText('Asha')).toBeVisible({ timeout: 10000 })

  // Take attendance: mark Asha present, save.
  await page.getByRole('link', { name: 'Take attendance →' }).click()
  await expect(page).toHaveURL(/\/attendance/, { timeout: 10000 })
  // Click 'P' and confirm it becomes selected (bold). Retry to absorb the React hydration
  // window — a click landing before the client handler attaches would be a no-op.
  const pBtn = page.getByRole('button', { name: 'P', exact: true }).first()
  await expect(async () => {
    await pBtn.click()
    await expect(pBtn).toHaveCSS('font-weight', '700', { timeout: 1000 })
  }).toPass({ timeout: 15000 })
  await page.getByRole('button', { name: 'Save attendance' }).click()
  await expect(page.getByText(/Saved 1/)).toBeVisible({ timeout: 10000 })

  // Reload: the save persisted AND the marker shows Asha still marked present (P selected/bold).
  await page.reload()
  await expect(page.getByRole('button', { name: 'Save attendance' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'P', exact: true }).first()).toHaveCSS('font-weight', '700')

  // Consolidated reflects 100% present
  await page.goto('/dashboard/batches')
  await page.getByRole('link', { name: /Chem A/ }).click()
  await page.getByRole('link', { name: 'Consolidated →' }).click()
  await expect(page.getByText('Asha')).toBeVisible({ timeout: 10000 })
  await expect(page.getByText('100%')).toBeVisible()
})
