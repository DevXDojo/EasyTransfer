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
  await a.locator('#targetIdInput').fill((await code.innerText()).trim())
  await a.locator('#connectButton').click()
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
  await Promise.all([a.close(), b.close()])
})
