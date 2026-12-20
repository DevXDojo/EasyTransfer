import type { Page } from '@playwright/test'

// Provide a deterministic video track without accessing the computer's camera.
export async function simulateCamera(page: Page, fixture?: string) {
  if (fixture)
    await page.route('**/camera-fixture', route =>
      route.fulfill({ path: fixture }),
    )
  await page.evaluate(async usePhoto => {
    const image = new window.Image()
    if (usePhoto) {
      image.src = '/camera-fixture'
      await image.decode()
    }
    Object.defineProperty(navigator.mediaDevices, 'enumerateDevices', {
      value: async () =>
        ['back', 'front'].map(deviceId => ({ kind: 'videoinput', deviceId })),
    })
    Object.defineProperty(navigator.mediaDevices, 'getUserMedia', {
      value: async (options: MediaStreamConstraints) => {
        if (window.sessionStorage.getItem('deny'))
          throw new DOMException('Denied', 'NotAllowedError')
        const video = options.video as MediaTrackConstraints
        const id = (video.deviceId as { exact?: string })?.exact || 'back'
        window.sessionStorage.setItem('facing', id)
        const canvas = document.createElement('canvas')
        const portrait = window.innerHeight > window.innerWidth
        canvas.width = portrait ? 720 : 1280
        canvas.height = portrait ? 1080 : 720
        const ctx = canvas.getContext('2d')!
        const media = canvas.captureStream()
        const track = media.getVideoTracks()[0]
        Object.defineProperty(track, 'getSettings', {
          value: () => ({ deviceId: id }),
        })
        function paint() {
          if (track.readyState !== 'live') return
          if (usePhoto) {
            const scale = Math.max(
              canvas.width / image.width,
              canvas.height / image.height,
            )
            const w = image.width * scale,
              h = image.height * scale
            ctx.drawImage(
              image,
              (canvas.width - w) / 2,
              (canvas.height - h) / 2,
              w,
              h,
            )
          } else {
            ctx.fillStyle = id === 'front' ? '#3976fe' : '#182749'
            ctx.fillRect(0, 0, canvas.width, canvas.height)
          }
          window.requestAnimationFrame(paint)
        }
        paint()
        return media
      },
    })
  }, !!fixture)
}
