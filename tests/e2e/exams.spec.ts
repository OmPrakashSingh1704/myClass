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

test('admin builds template+exam+marks; student sees result', async ({ page, context }) => {
  test.setTimeout(120_000)
  const adminEmail = `exadmin_${Date.now()}@test.dev`
  const studentEmail = `exstud_${Date.now()}@test.dev`

  // --- Admin: sign up + onboard ---
  await loginViaOtp(page, adminEmail)
  await expect(page).toHaveURL(/\/onboarding/, { timeout: 15000 })
  await page.getByPlaceholder('Institute name').fill('Exams E2E')
  await page.getByRole('button', { name: /Create institute/ }).click()
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15000 })

  // --- Admin: create batch + add student ---
  await page.goto('/dashboard/batches')
  await page.getByPlaceholder('Batch name').fill('Grade 5')
  await page.getByRole('button', { name: 'Add batch' }).click()
  await page.getByRole('link', { name: /Grade 5/ }).click()
  await page.getByPlaceholder('Student name').fill('Aarav')
  await page.getByPlaceholder('Roll no').fill('1')
  await page.getByRole('button', { name: 'Add student' }).click()
  await expect(page.getByText('Aarav')).toBeVisible({ timeout: 10000 })

  // --- Admin: create marksheet template with one subject ---
  await page.goto('/dashboard/templates')
  await page.getByPlaceholder('Template name (e.g. Term Exam)').fill('Term 1')
  await page.locator('input[placeholder="Subject"]').first().fill('Math')
  await page.getByRole('button', { name: 'Create template' }).click()
  await expect(page.getByText(/Term 1/)).toBeVisible({ timeout: 10000 })

  // --- Admin: create exam from template inside the batch ---
  await page.goto('/dashboard/batches')
  await page.getByRole('link', { name: /Grade 5/ }).click()
  await page.getByRole('link', { name: 'Exams →' }).click()
  // The select has a default "Template…" option; select by label (the template name)
  await page.locator('select').first().selectOption({ label: 'Term 1' })
  await page.getByPlaceholder('Exam name').fill('Unit Test 1')
  await page.getByRole('button', { name: 'Create exam' }).click()
  // After creation the router.refresh() brings the new exam link into the list
  await expect(page.getByRole('link', { name: /Unit Test 1/ })).toBeVisible({ timeout: 10000 })
  await page.getByRole('link', { name: /Unit Test 1/ }).click()

  // --- Admin: enter marks (single number input for Math) ---
  await page.locator('input[type=number]').first().fill('88')
  await page.getByRole('button', { name: 'Save marks' }).click()
  // Message format: "Saved 1, cleared 0, skipped 0."
  await expect(page.getByText(/Saved 1/)).toBeVisible({ timeout: 10000 })

  // --- Admin: provision a student login ---
  await page.goto('/dashboard/students')
  await expect(page.getByText('Aarav')).toBeVisible({ timeout: 10000 })

  // Retry click to absorb React hydration window (same pattern as portal.spec.ts)
  await expect(async () => {
    await page.getByRole('button', { name: 'Add login' }).first().click()
    await expect(page.getByPlaceholder('email')).toBeVisible({ timeout: 1000 })
  }).toPass({ timeout: 15000 })

  await page.getByPlaceholder('email').fill(studentEmail)
  await page.getByPlaceholder('name').fill('Aarav')
  await page.getByRole('button', { name: 'Create' }).click()
  await expect(page.getByText(/Login created for/)).toBeVisible({ timeout: 15000 })

  // --- Student: switch identity and log in ---
  await context.clearCookies()
  await loginViaOtp(page, studentEmail)
  // Student has no institute to create; lands directly on /dashboard
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15000 })

  // --- Student: view marks portal ---
  await page.goto('/dashboard/me/marks')
  // Result line: "Unit Test 1 — 88/100 · 88% · Grade B · Pass"
  await expect(page.getByText(/Unit Test 1/)).toBeVisible({ timeout: 10000 })
  await expect(page.getByText(/88\/100/)).toBeVisible()
  // The Marksheet download button is rendered by DownloadMarksheet component
  await expect(page.getByRole('button', { name: 'Marksheet' }).first()).toBeVisible()
})
