import { Buffer } from 'node:buffer'
import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

test('two browser contexts exchange text and a multi-chunk file', async ({
  browser,
}) => {
  const [a, b] = await Promise.all([browser.newPage(), browser.newPage()])
  await Promise.all([a.goto('/'), b.goto('/')])
  const code = b.locator('.clientId-cluster')
  await expect(code).toHaveText(/^[A-Z0-9]{4}\s*$/)
  if (process.env.PW_SHOTS)
    await a.screenshot({ path: 'test-results/desktop.png', fullPage: true })
  await a.getByRole('button', { name: 'Pair by QR' }).click()
  await expect(a.locator('.qrbox img')).toHaveAttribute('src', /^data:image/)
  await a.locator('#targetIdInput').fill((await code.innerText()).trim())
  await a.locator('#connectButton').click()
  await expect(b.locator('#textInput')).toBeDisabled()
  await b.locator('#accept').click()
  await expect(a.locator('#textInput')).toBeEnabled({ timeout: 15000 })
  await a.locator('#textInput').fill('hello peer')
  await a.locator('#sendButton').click()
  await expect(b.getByText('hello peer', { exact: true })).toBeVisible()
  const buffer = Buffer.alloc(700001)
  for (let i = 0; i < buffer.length; i++) buffer[i] = i % 251
  await b.locator('#fileInput').setInputFiles({
    name: 'fixture.bin',
    mimeType: 'application/octet-stream',
    buffer,
  })
  const link = a.locator('[download="fixture.bin"]')
  await expect(link).toHaveAttribute('href', /^blob:/)
  const download = a.waitForEvent('download')
  await link.click()
  expect(
    (await readFile(await (await download).path())).equals(buffer),
  ).toBeTruthy()
  await expect(b.locator('.upload-item.file.success')).toHaveCount(1)

  await a.setViewportSize({ width: 320, height: 720 })
  await a.emulateMedia({ colorScheme: 'dark' })
  const name = 'EasyTransfer-' + 'mobile-review-'.repeat(8) + 'final.png'
  await b.locator('#fileInput').setInputFiles({
    name,
    mimeType: 'image/png',
    buffer: await readFile('../assets/favicon.png'),
  })
  const received = a
    .locator('.download-item.file.success')
    .filter({ hasText: name })
  await expect(received).toBeVisible()
  expect(
    await a.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(320)
  const preview = received.getByRole('button', { name: /Preview/i })
  await preview.focus()
  await expect(preview).toBeFocused()
  await a.keyboard.press('Enter')
  const viewer = a.getByRole('dialog')
  await expect(viewer.locator('img')).toBeVisible()
  await expect(viewer.getByRole('link', { name: 'Download' })).toHaveAttribute(
    'download',
    name,
  )
  await a.keyboard.press('=')
  await expect(viewer.locator('output')).toHaveText('1.5×')
  await a.keyboard.press('0')
  await expect(viewer.locator('output')).toHaveText('1×')
  await a.keyboard.press('Escape')
  await expect(a.getByRole('dialog')).toHaveCount(0)
  await a.getByRole('button', { name: 'Clear finished' }).click()
  await expect(a.locator('.upload-item, .download-item')).toHaveCount(0)
  await expect(b.locator('.upload-item.file.success')).toHaveCount(2)
  await Promise.all([a.close(), b.close()])
})

test('small screens support dark mode without horizontal overflow', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  if (process.env.PW_SHOTS)
    await page.screenshot({ path: 'test-results/mobile.png', fullPage: true })
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(360)
})

test('mobile settings validate ICE servers and preserve the device code', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/')
  const device = page.locator('.clientId-cluster')
  await expect(device).toHaveText(/^[A-Z0-9]{4}\s*$/)
  const code = await device.innerText()
  const open = page.getByRole('button', { name: 'Settings', exact: true })
  await open.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  expect(
    await dialog.evaluate(el => el.scrollWidth <= el.clientWidth),
  ).toBeTruthy()
  const html = page.locator('html')
  const dark = dialog.getByRole('radio', { name: 'Dark' })
  const network = dialog.getByRole('button', { name: 'Network settings' })
  const save = dialog.getByRole('button', { name: 'Save', exact: true })
  await dark.check()
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(html).toHaveAttribute('data-theme', 'light')
  await open.click()
  await dark.check()
  await network.click()
  await expect(dialog.getByRole('button', { name: 'Back' })).toBeFocused()
  const first = dialog.locator('#server-0')
  const initial = await first.inputValue()
  await dialog.getByRole('button', { name: 'Add server' }).click()
  const turn = dialog.locator('#server-1')
  await expect(turn).toBeFocused()
  await expect(save).toBeDisabled()
  await turn.fill('turns:example.org:5349')
  await dialog.getByLabel('Username').fill('example')
  await expect(save).toBeDisabled()
  await dialog.getByLabel('Password').fill('test-only')
  await expect(save).toBeEnabled()
  await turn.fill('stun:example.org:3478')
  await expect(dialog.getByLabel('Password')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'JSON' }).click()
  const ice = dialog.locator('#ice-servers')
  const previous = await ice.inputValue()
  expect(previous).not.toContain('credential')
  for (const input of [
    '',
    'invalid',
    'null',
    '[]',
    '{"urls":"turn:example.org"}',
  ]) {
    await ice.fill(input)
    await expect(save).toBeDisabled()
    await expect(dialog.getByRole('alert')).toBeVisible()
  }
  await ice.fill(previous)
  await expect(save).toBeEnabled()
  await dialog.getByRole('button', { name: 'Edit fields' }).click()
  await expect(turn).toHaveValue('stun:example.org:3478')
  await dialog.getByRole('button', { name: 'Remove server 2' }).click()
  await expect(first).toHaveValue(initial)
  await dialog.locator('#max-connection-number').fill('3')
  await save.click()
  await expect(dialog).toHaveCount(0)
  await expect(html).toHaveAttribute('data-theme', 'dark')
  await expect(device).toHaveText(code)
  await open.click()
  await network.click()
  await expect(dialog.locator('#max-connection-number')).toHaveValue('3')
  await first.fill('stun:example.org:3478')
  await dialog.getByRole('button', { name: 'Restore defaults' }).click()
  await expect(dialog.locator('#max-connection-number')).toHaveValue('10')
  await expect(first).toHaveValue(initial)
  await first.fill('stun:example.org:3478')
  await dialog.getByRole('button', { name: 'Back' }).click()
  await expect(network).toBeFocused()
  await dialog.locator('.cancel-button').click()
  await expect(dialog).toHaveCount(0)
  await open.click()
  await network.click()
  await expect(dialog.locator('#max-connection-number')).toHaveValue('3')
  await expect(first).toHaveValue(initial)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
})

test('settings keep actions visible on a short screen and persist saved preferences', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 520 })
  await page.goto('/')
  const dialog = page.getByRole('dialog')
  const open = page.locator('header button')
  await open.click()
  await dialog.locator('#enable-img-display').uncheck()
  await dialog.locator('#language').selectOption('de')
  await dialog.locator('.save-button').click()
  await expect(page.locator('html')).toHaveAttribute('lang', 'de')
  await page.reload()
  await open.focus()
  await page.keyboard.press('Enter')
  await expect(dialog.locator('#enable-img-display')).not.toBeChecked()
  await expect(dialog.locator('.save-button')).toBeInViewport({ ratio: 1 })
  await expect(dialog.locator('.cancel-button')).toBeInViewport({ ratio: 1 })
  const fits = () =>
    dialog.locator('.viewport').evaluate(el => el.scrollWidth <= el.clientWidth)
  expect(await fits()).toBeTruthy()
  await dialog.locator('.network').click()
  await dialog.locator('.add').click()
  await dialog.locator('#server-1').fill('turn:example.org:3478')
  expect(await fits()).toBeTruthy()
  await expect(dialog.locator('.save-button')).toBeInViewport({ ratio: 1 })
  await page.keyboard.press('Escape')
  await expect(open).toBeFocused()
})

test('pairing stays reachable at phone and tablet widths with longer labels', async ({
  page,
}) => {
  await page.goto('/')
  for (const [language, width] of [
    ['de', 320],
    ['ru', 390],
    ['fr', 768],
    ['zh-CN', 844],
  ] as const) {
    await page.setViewportSize({ width, height: 800 })
    await page.evaluate(
      language => window.localStorage.setItem('language', language),
      language,
    )
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('lang', language)
    await expect(page.locator('.clientId-cluster')).toHaveText(
      /^[A-Z0-9]{4}\s*$/,
    )
    await expect(page.locator('#targetIdInput')).toBeInViewport()
    await expect(page.locator('#connectButton')).toBeInViewport()
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width)
  }
})
