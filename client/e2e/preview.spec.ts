import { test, expect } from '@playwright/test'
import { simulateCamera } from './camera'
import { Buffer } from 'node:buffer'
import { readFile } from 'node:fs/promises'
test('preview populated desktop and mobile layouts with a paced transfer', async ({
  browser,
}) => {
  test.setTimeout(60000)
  const output = process.env.PW_PREVIEW
  test.skip(!output, 'Screenshots are opt-in')
  const colorScheme = process.env.PW_DARK ? 'dark' : 'light'
  const [a, b] = await Promise.all([
    browser.newPage({
      deviceScaleFactor: process.env.PW_SCALE
        ? Number(process.env.PW_SCALE)
        : 1.5,
      colorScheme,
      viewport: { width: 1600, height: 960 },
    }),
    browser.newPage({
      viewport: { width: 390, height: 844 },
      colorScheme,
      deviceScaleFactor: process.env.PW_SCALE
        ? Number(process.env.PW_SCALE)
        : 2,
      isMobile: true,
      hasTouch: true,
    }),
  ])
  for (const p of [a, b]) {
    await p.addInitScript(() => {
      const slice = File.prototype.slice
      File.prototype.slice = function (start, end, type) {
        if (this.name === '旅行短片 · 初剪.mp4') {
          window.sessionStorage.setItem(
            'progress',
            String((start || 0) / this.size),
          )
        }
        return slice.call(this, start, end, type)
      }
      window.localStorage.setItem('language', 'zh-CN')
      const read = Blob.prototype.arrayBuffer
      Blob.prototype.arrayBuffer = async function () {
        await new Promise(resolve => window.setTimeout(resolve, 15))
        return read.call(this)
      }
    })
  }
  await Promise.all([a.goto('/'), b.goto('/')])
  const code = b.locator('.clientId-cluster')
  await expect(code).toHaveText(/^[A-Z0-9]{4}\s*$/)
  await Promise.all([
    a.screenshot({ path: output + '/pair-desktop.png', fullPage: true }),
    b.screenshot({ path: output + '/pair-mobile.png', fullPage: true }),
  ])
  await a.locator('#targetIdInput').fill((await code.innerText()).trim())
  await a.locator('#connectButton').click()
  await b.locator('#accept').click()
  await expect(a.locator('#textInput')).toBeEnabled({ timeout: 15000 })
  const scene = process.env.PW_CAMERA_FIXTURE
  for (const [p, message, name] of [
    [
      a,
      '先看看这张封面，视频也发你了。',
      scene ? '旅行相册封面.jpg' : 'EasyTransfer 封面.png',
    ],
    [b, '收到，改动都标在文档里了。', '分镜修改意见.pdf'],
  ] as const) {
    await p.locator('#textInput').fill(message)
    await p.locator('#sendButton').click()
    await p.locator('#fileInput').setInputFiles({
      name,
      mimeType:
        p === a ? (scene ? 'image/jpeg' : 'image/png') : 'application/pdf',
      buffer:
        p === a
          ? await readFile(scene || '../assets/og-image.png')
          : Buffer.alloc(386000),
    })
    await expect(p.locator('.upload-item.file.success')).toBeVisible()
  }
  const clip = process.env.PW_VIDEO_FIXTURE
  if (clip) {
    await b.locator('#fileInput').setInputFiles({
      name: '湖边日落.mp4',
      mimeType: 'video/mp4',
      buffer: await readFile(clip),
    })
    await expect(a.locator('.media > video')).toBeVisible()
    await expect(b.locator('.media > video')).toBeVisible()
    for (const p of [a, b]) {
      await p
        .locator('.media > video')
        .evaluate(async (video: HTMLVideoElement) => {
          await video.play()
          video.pause()
          video.currentTime = 0.3
        })
    }
  }
  const video = (name: string, mb: number) => ({
    name,
    mimeType: 'application/octet-stream',
    buffer: Buffer.alloc(mb * 1024 ** 2),
  })
  await b.locator('#fileInput').setInputFiles(video('分镜和配乐.zip', 14))
  await a.locator('#fileInput').setInputFiles(video('旅行短片 · 初剪.mp4', 24))
  await expect(b.locator('.upload-item[data-state="sending"]')).toContainText(
    '剩余',
  )
  await b.getByRole('button', { name: '暂停', exact: true }).click()
  await b.mouse.move(1, 1)
  await expect(a.locator('.download-item[data-state="paused"]')).toBeVisible()
  await expect(a.locator('.upload-item[data-state="sending"]')).toContainText(
    '剩余',
  )
  await expect(
    b.locator('.download-item[data-state="receiving"]'),
  ).toContainText('剩余')
  await expect
    .poll(
      () => a.evaluate(() => Number(window.sessionStorage.getItem('progress'))),
      {
        timeout: 12000,
      },
    )
    .toBeGreaterThan(0.35)
  for (const p of [a, b]) {
    await p.evaluate(() => window.scrollTo(0, 0))
    const activity = p.locator('.upload-item, .download-item')
    await expect(activity).toHaveCount(clip ? 7 : 6)
    const running = activity.and(
      p.locator('[data-state="sending"],[data-state="receiving"]'),
    )
    const paused = activity.and(p.locator('[data-state="paused"]'))
    await expect(running).toBeInViewport({ ratio: 0.9 })
    await expect(paused).toBeInViewport({ ratio: 0.9 })
    if (p === b)
      expect((await running.boundingBox())!.y).toBeLessThan(
        (await paused.boundingBox())!.y,
      )
  }
  const paused = (p: typeof a) =>
    p.locator('[data-state="paused"] progress').getAttribute('value')
  await expect.poll(() => paused(a)).toEqual(await paused(b))
  for (const p of [a, b])
    expect(
      await p.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(p.viewportSize()!.width)
  await Promise.all([
    a.screenshot({ path: output + '/desktop.png', fullPage: true }),
    b.screenshot({ path: output + '/mobile.png', fullPage: true }),
  ])
  for (const [page, size] of [
    [a, 'desktop'],
    [b, 'mobile'],
  ] as const) {
    const dialog = page.getByRole('dialog')
    const picture = page.locator('.image-preview')
    await picture.click()
    await expect(dialog.locator('img')).toBeVisible()
    await expect(dialog.locator('.info span')).toContainText('×')
    await page.mouse.move(1, 1)
    await page.screenshot({ path: output + '/image-view-' + size + '.png' })
    await dialog.getByRole('button', { name: '放大', exact: true }).click()
    await expect(dialog.locator('output')).toHaveText('1.5×')
    await dialog.getByRole('button', { name: '适应窗口' }).click()
    await expect(dialog.locator('output')).toHaveText('1×')
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    if (clip) {
      const player = page.locator('.media > video')
      await page.locator('.media .expand').click()
      await expect(dialog.locator('video')).toBeVisible()
      await expect
        .poll(() =>
          dialog
            .locator('video')
            .evaluate((v: HTMLVideoElement) => v.currentTime),
        )
        .toBeCloseTo(0.3)
      await dialog.locator('video').evaluate(async (v: HTMLVideoElement) => {
        await v.play()
        v.pause()
        v.currentTime = 3.25
      })
      await expect
        .poll(() =>
          dialog
            .locator('video')
            .evaluate((v: HTMLVideoElement) => v.readyState),
        )
        .toBeGreaterThanOrEqual(2)
      await page.mouse.move(1, 1)
      await page.screenshot({ path: output + '/video-view-' + size + '.png' })
      await dialog.getByRole('button', { name: '关闭' }).click()
      await expect(dialog).toHaveCount(0)
      await expect
        .poll(() => player.evaluate((v: HTMLVideoElement) => v.currentTime))
        .toBeCloseTo(3.25)
    }
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.getByRole('button', { name: '设置', exact: true }).click()
    await expect(dialog).toBeVisible()
    await page.mouse.move(0, 0)
    await page.screenshot({ path: output + '/settings-' + size + '.png' })
    await dialog.getByRole('button', { name: '网络设置', exact: true }).click()
    await expect(dialog.locator('#server-0')).toBeVisible()
    await page.mouse.move(1, 1)
    await page.screenshot({ path: output + '/network-' + size + '.png' })
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
    await simulateCamera(
      page,
      process.env.PW_CAMERA_FIXTURE || '../assets/og-image.png',
    )
    await page.locator('#camera').click()
    await expect(dialog.locator('.flip')).toBeVisible()
    await dialog.locator('.toggle').click()
    await page.mouse.move(1, 1)
    await page.screenshot({ path: output + '/camera-' + size + '.png' })
    await dialog.locator('.snapshot-button').click()
    await expect(dialog.locator('canvas')).toBeVisible()
    await page.mouse.move(1, 1)
    await page.screenshot({ path: output + '/photo-' + size + '.png' })
    await page.keyboard.press('Escape')
    await expect(dialog).toHaveCount(0)
  }
  await Promise.all([a.close(), b.close()])
})
