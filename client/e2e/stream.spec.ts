import { test, expect, type Page } from '@playwright/test'
import { simulateCamera } from './camera'
import { Buffer } from 'node:buffer'
import { readFile, truncate, writeFile } from 'node:fs/promises'

async function pair(sender: Page, receiver: Page) {
  const code = receiver.locator('.clientId-cluster')
  await expect(code).toHaveText(/^[A-Z0-9]{4}\s*$/)
  await sender.locator('#targetIdInput').fill((await code.innerText()).trim())
  await sender.locator('#connectButton').click()
  await receiver.locator('#accept').click()
  await expect(sender.locator('#textInput')).toBeEnabled({ timeout: 15000 })
}

test('pause, disconnect and resume from the contiguous part on the receiver', async ({
  browser,
}) => {
  test.setTimeout(60000)
  const [sender, receiver] = await Promise.all([
    browser.newPage(),
    browser.newPage(),
  ])
  await sender.addInitScript(() => {
    const slice = File.prototype.slice
    const read = Blob.prototype.arrayBuffer
    File.prototype.slice = function (start, end, type) {
      if (window.sessionStorage.getItem('first') === null)
        window.sessionStorage.setItem('first', String(start || 0))
      window.sessionStorage.setItem('last', String(start || 0))
      return slice.call(this, start, end, type)
    }
    Blob.prototype.arrayBuffer = async function () {
      await new Promise(resolve => window.setTimeout(resolve, 20))
      return read.call(this)
    }
  })
  await Promise.all([sender.goto('/'), receiver.goto('/')])
  await pair(sender, receiver)
  const buffer = Buffer.alloc(6 * 1024 ** 2 + 17)
  for (let i = 0; i < buffer.length; i++) buffer[i] = i % 251
  await sender.locator('#fileInput').setInputFiles({
    name: 'resume.bin',
    mimeType: 'application/octet-stream',
    buffer,
  })
  await expect
    .poll(() =>
      sender.evaluate(() => Number(window.sessionStorage.getItem('last'))),
    )
    .toBeGreaterThan(1024 ** 2)
  await sender.getByRole('button', { name: 'Pause', exact: true }).click()
  await expect(
    receiver.locator('.download-item[data-state="paused"]'),
  ).toBeVisible()
  const progress = (p: Page) =>
    p.locator('[data-state="paused"] progress').getAttribute('value')
  await expect.poll(() => progress(receiver)).toEqual(await progress(sender))
  await sender.getByRole('button', { name: 'Disconnect', exact: true }).click()
  for (const p of [sender, receiver])
    await expect(p.locator('[data-state="failed"]')).toHaveCount(1)
  await pair(sender, receiver)
  await sender.evaluate(() => window.sessionStorage.removeItem('first'))
  await sender.getByRole('button', { name: 'Resume', exact: true }).click()
  await expect(sender.locator('.upload-item.file.success')).toHaveCount(1, {
    timeout: 20000,
  })
  const first = await sender.evaluate(() =>
    Number(window.sessionStorage.getItem('first')),
  )
  expect(first).toBeGreaterThan(0)
  expect(first).toBeLessThan(buffer.length)
  await expect(receiver.locator('.download-item.file')).toHaveCount(1)
  const download = receiver.waitForEvent('download')
  await receiver.locator('[download="resume.bin"]').click()
  expect((await readFile(await (await download).path())).equals(buffer)).toBe(
    true,
  )
  await Promise.all([sender.close(), receiver.close()])
})

test('large transfer requires consent and sends receipt only after the writer closes', async ({
  browser,
}, info) => {
  test.setTimeout(120000)
  const [sender, receiver] = await Promise.all([
    browser.newPage(),
    browser.newPage(),
  ])
  await receiver.addInitScript(() => {
    // Substitute a private browser file for the native picker, keeping the real writable stream.
    Object.defineProperty(window, 'showSaveFilePicker', {
      value: async ({ suggestedName }: { suggestedName: string }) => ({
        createWritable: async () => {
          const dir = await navigator.storage.getDirectory()
          const handle = await dir.getFileHandle(suggestedName, {
            create: true,
          })
          const writer = await handle.createWritable()
          let bytes = 0
          window.sessionStorage.setItem('suggestion', suggestedName)
          return {
            async write(data: Uint8Array<ArrayBuffer>) {
              await writer.write(data)
              bytes += data.byteLength
            },
            async abort() {
              await writer.abort()
            },
            async close() {
              window.sessionStorage.setItem('bytes', String(bytes))
              await new Promise(resolve =>
                window.addEventListener('allow-close', resolve, { once: true }),
              )
              await writer.close()
            },
          }
        },
      }),
    })
  })
  await Promise.all([sender.goto('/'), receiver.goto('/')])
  await pair(sender, receiver)
  const path = info.outputPath('large.bin')
  const size = 128 * 1024 ** 2 + 1
  await writeFile(path, 'test')
  await truncate(path, size)
  await sender.locator('#fileInput').setInputFiles(path)
  await expect(
    receiver.locator('.download-item[data-state="selecting"]'),
  ).toBeVisible()
  expect(
    await receiver.evaluate(() => window.sessionStorage.getItem('suggestion')),
  ).toBeNull()
  await receiver.getByRole('button', { name: 'Save', exact: true }).click()
  await expect
    .poll(
      () =>
        receiver.evaluate(() => Number(window.sessionStorage.getItem('bytes'))),
      { timeout: 90000 },
    )
    .toBe(size)
  expect(
    await receiver.evaluate(() => window.sessionStorage.getItem('suggestion')),
  ).toBe('large.bin')
  await expect(sender.locator('.upload-item.file.success')).toHaveCount(0)
  await receiver.evaluate(() => window.dispatchEvent(new Event('allow-close')))
  await expect(sender.locator('.upload-item.file.success')).toHaveCount(1)
  await expect(receiver.locator('.download-item.file.success')).toHaveCount(1)
  await expect(receiver.locator('[download="large.bin"]')).toHaveCount(0)
  const saved = await receiver.evaluate(async () => {
    const dir = await navigator.storage.getDirectory()
    const file = await (await dir.getFileHandle('large.bin')).getFile()
    return {
      size: file.size,
      prefix: await file.slice(0, 4).text(),
      tail: await file.slice(-1).text(),
    }
  })
  expect(saved).toEqual({ size, prefix: 'test', tail: '\0' })
  await Promise.all([sender.close(), receiver.close()])
})

test('disconnect stops an active or pending camera session', async ({
  browser,
}) => {
  const [sender, receiver] = await Promise.all([
    browser.newPage(),
    browser.newPage(),
  ])
  await sender.addInitScript(() => {
    const canvas = document.createElement('canvas')
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: async () => {
        const stream = canvas.captureStream()
        const track = stream.getVideoTracks()[0]
        Object.defineProperty(window, 'fixtureTrack', {
          value: track,
          configurable: true,
        })
        if (window.sessionStorage.getItem('late')) {
          await new Promise(resolve =>
            window.addEventListener('grant', resolve, { once: true }),
          )
        }
        return stream
      },
    })
  })
  await Promise.all([sender.goto('/'), receiver.goto('/')])
  for (const late of [false, true]) {
    await pair(sender, receiver)
    if (late)
      await sender.evaluate(() => window.sessionStorage.setItem('late', '1'))
    await sender.locator('#camera').click()
    const trackState = () =>
      sender.evaluate(
        () =>
          (window as Window & { fixtureTrack?: MediaStreamTrack }).fixtureTrack
            ?.readyState,
      )
    await expect.poll(trackState).toBe('live')
    if (!late) await expect(sender.locator('#cameradisplay')).toBeVisible()
    await receiver
      .getByRole('button', { name: 'Disconnect', exact: true })
      .click()
    await expect(sender.locator('#targetIdInput')).toBeVisible()
    if (late)
      await sender.evaluate(() => window.dispatchEvent(new Event('grant')))
    await expect.poll(trackState).toBe('ended')
    await expect(sender.locator('#cameradisplay')).toBeHidden()
  }
  await Promise.all([sender.close(), receiver.close()])
})

test('camera denial, switching, retake and a confirmed photo transfer', async ({
  browser,
}) => {
  const [sender, receiver] = await Promise.all([
    browser.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    }),
    browser.newPage(),
  ])
  await Promise.all([sender.goto('/'), receiver.goto('/')])
  await pair(sender, receiver)
  await simulateCamera(sender)
  const dialog = sender.getByRole('dialog')
  const shutter = dialog.locator('.snapshot-button')
  const grid = dialog.getByRole('button', { name: 'Grid' })
  await sender.evaluate(() => window.sessionStorage.setItem('deny', '1'))
  await sender.locator('#camera').click()
  await expect(dialog.getByRole('alert')).toContainText('Allow camera access')
  await sender.evaluate(() => window.sessionStorage.removeItem('deny'))
  await dialog.getByRole('button', { name: 'Retry' }).click()
  await expect(shutter).toBeEnabled()
  await grid.click()
  await expect(grid).toHaveAttribute('aria-pressed', 'true')
  await dialog.getByRole('button', { name: 'Switch camera' }).click()
  await expect
    .poll(() => sender.evaluate(() => window.sessionStorage.getItem('facing')))
    .toBe('front')
  await expect(shutter).toBeEnabled()
  await shutter.click()
  await expect(dialog.locator('canvas')).toBeVisible()
  await expect(dialog.locator('.grid')).toHaveCount(0)
  expect(
    await dialog
      .locator('video')
      .evaluate((v: HTMLVideoElement) => v.srcObject === null),
  ).toBe(true)
  await expect(receiver.locator('.download-item')).toHaveCount(0)
  await dialog.getByRole('button', { name: 'Retake' }).click()
  await expect(shutter).toBeEnabled()
  await sender.setViewportSize({ width: 740, height: 360 })
  await expect(shutter).toBeInViewport({ ratio: 1 })
  await shutter.click()
  const send = dialog.getByRole('button', { name: 'Send photo' })
  await expect(send).toBeInViewport({ ratio: 1 })
  await send.click()
  await expect(dialog).toHaveCount(0)
  const photo = receiver.locator(
    '.download-item.file.success .image-preview img',
  )
  await expect(photo).toBeVisible()
  await expect
    .poll(() =>
      photo.evaluate((img: HTMLImageElement) => [
        img.naturalWidth,
        img.naturalHeight,
      ]),
    )
    .toEqual([720, 1080])
  await expect(receiver.locator('.download-item')).toHaveCount(1)
  await Promise.all([sender.close(), receiver.close()])
})
