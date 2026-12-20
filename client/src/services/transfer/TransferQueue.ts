import { TRANSFER_CONFIG as config } from '@/config/transferConfig'

export function chooseChannel(channels: RTCDataChannel[], control = false) {
  const open = channels.filter(c => c.readyState === 'open')
  if (!open.length || open.length !== channels.length)
    throw new Error('disconnected')
  if (
    open.reduce((sum, c) => sum + c.bufferedAmount, 0) >=
    config.maxBufferedAmount
  )
    return
  if (control || open.length === 1) return open[0]
  return open
    .slice(1)
    .reduce((a, b) => (a.bufferedAmount <= b.bufferedAmount ? a : b))
}

export class TransferQueue {
  private active = 0
  private waiting: (() => void)[] = []
  // Reserve a slot before reading, including on retries. Never queue file bytes.
  async run(task: () => Promise<void>) {
    if (this.active >= 4)
      await new Promise<void>(resolve => this.waiting.push(resolve))
    else this.active++
    try {
      await task()
    } finally {
      const next = this.waiting.shift()
      if (next) next()
      else this.active--
    }
  }
}

export function waitForDrain(channels: RTCDataChannel[]) {
  return new Promise<void>(resolve => {
    const finish = () => {
      window.clearTimeout(timer)
      for (const c of channels)
        c.removeEventListener('bufferedamountlow', finish)
      resolve()
    }
    const timer = window.setTimeout(finish, 100)
    for (const c of channels) c.addEventListener('bufferedamountlow', finish)
  })
}
