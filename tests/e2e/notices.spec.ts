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

test('admin posts a notice and it appears in the list', async ({ page }) => {
  test.setTimeout(90_000)
  const email = `notice_${Date.now()}@test.dev`
  await page.goto('/login')
  await page.getByPlaceholder('you@example.com').fill(email)
  await page.getByRole('button', { name: 'Send code' }).click()
  await page.getByPlaceholder('6-digit code').fill(await latestOtp(email))
  await page.getByRole('button', { name: 'Verify' }).click()
  await expect(page).toHaveURL(/\/onboarding/, { timeout: 15000 })
  await page.getByPlaceholder('Institute name').fill('Notices E2E')
  await page.getByRole('button', { name: /Create institute/ }).click()
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15000 })

  await page.goto('/dashboard/notices')
  await page.getByPlaceholder('Title').fill('Holiday tomorrow')
  await page.getByPlaceholder('Message').fill('No classes on Friday.')

  // Retry the click to absorb React hydration window — a click landing before
  // the client handler attaches would be a no-op.
  const btn = page.getByRole('button', { name: 'Post notice' })
  await expect(async () => {
    await btn.click()
    await expect(page.getByText('Holiday tomorrow')).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 15000 })

  await expect(page.getByText('No classes on Friday.')).toBeVisible()

  await page.reload()
  await expect(page.getByText('Holiday tomorrow')).toBeVisible({ timeout: 10000 })
})
