import { test, expect } from '@playwright/test'

const MAILPIT = 'http://127.0.0.1:54324'

async function latestOtp(email: string): Promise<string> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const list = await fetch(`${MAILPIT}/api/v1/messages?limit=50`).then((r) => r.json())
    const msg = (list.messages ?? []).find((m: any) =>
      (m.To ?? []).some((t: any) => t.Address?.toLowerCase() === email.toLowerCase()),
    )
    if (msg) {
      const full = await fetch(`${MAILPIT}/api/v1/message/${msg.ID}`).then((r) => r.json())
      const body = `${full.Text ?? ''} ${full.HTML ?? ''}`
      const m = body.match(/\b(\d{6})\b/)
      if (m) return m[1]
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error(`OTP email for ${email} not found in Mailpit`)
}

test('new user signs up, creates institute, lands on dashboard', async ({ page, context }) => {
  const email = `e2e_${Date.now()}@test.dev`

  await page.goto('/login')
  await page.getByPlaceholder('you@example.com').fill(email)
  await page.getByRole('button', { name: 'Send code' }).click()

  const otp = await latestOtp(email)
  await page.getByPlaceholder('6-digit code').fill(otp)
  await page.getByRole('button', { name: 'Verify' }).click()

  await expect(page).toHaveURL(/\/onboarding/, { timeout: 15000 })
  await page.getByPlaceholder('Institute name').fill('E2E Coaching')
  await page.getByRole('button', { name: /Create institute/ }).click()

  await expect(page).toHaveURL(/\/dashboard/)
  await expect(page.getByText(/Manage your institute/)).toBeVisible()

  // True end-to-end check of the access-token hook: @supabase/ssr stores the session in
  // cookies (sb-*-auth-token, possibly chunked + "base64-" prefixed). Decode + assert claims.
  const cookies = await context.cookies()
  const parts = cookies
    .filter((c) => /-auth-token(\.\d+)?$/.test(c.name))
    .sort((a, b) => a.name.localeCompare(b.name))
  expect(parts.length, 'auth-token cookie must exist').toBeGreaterThan(0)
  let raw = decodeURIComponent(parts.map((c) => c.value).join(''))
  if (raw.startsWith('base64-')) raw = Buffer.from(raw.slice('base64-'.length), 'base64').toString('utf8')
  const session = JSON.parse(raw)
  const payload = JSON.parse(Buffer.from(session.access_token.split('.')[1], 'base64').toString('utf8'))
  expect(payload.institute_id, 'JWT must carry institute_id claim from the hook').toBeTruthy()
  expect(payload.user_role).toBe('admin')
})
