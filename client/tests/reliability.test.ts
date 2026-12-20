import { it, expect, vi } from 'vitest'
import { TransferManager } from '@/services/transfer/TransferManager'
import { chooseChannel, TransferQueue } from '@/services/transfer/TransferQueue'
import { TRANSFER_CONFIG as cfg } from '@/config/transferConfig'
import { FileProtocol } from '@/utils/fileProtocol'

function setup() {
  const send = vi.fn()
  const channel = Object.assign(new EventTarget(), {
    send,
    readyState: 'open',
    bufferedAmount: 0,
    protocol: 'et/2',
    label: 'fileTransfer0',
  }) as unknown as RTCDataChannel & { bufferedAmount: number }
  const manager = new TransferManager(() => [channel], vi.fn())
  manager.bind({ ...channel } as RTCDataChannel)
  return {
    manager,
    send,
    channel,
    reply: (kind: string) =>
      channel.onmessage?.(
        new MessageEvent('message', {
          data: JSON.stringify({ kind, id: manager.sent[0].id }),
        }),
      ),
  }
}
it('waits for room, then waits for the receiver before completing', async () => {
  const { manager, channel, reply, send } = setup()
  channel.bufferedAmount = cfg.maxBufferedAmount + 1
  const sending = manager.send([new File(['abc'], 'file')])
  reply('ready')
  await new Promise(resolve => window.setTimeout(resolve, 40))
  expect(send).toHaveBeenCalledTimes(1)
  expect(manager.sent[0].progress).toBe(0)
  channel.bufferedAmount = 0
  channel.dispatchEvent(new Event('bufferedamountlow'))
  await sending
  expect(manager.sent[0].success).toBe(false)
  expect(manager.sent[0].state).toBe('waiting')
  reply('ack')
  expect(manager.sent[0].success).toBe(true)
  manager.clear()
  expect(manager.sent).toHaveLength(0)
})
it('stops waiting after bounded retries', async () => {
  const { manager } = setup()
  const sending = manager.send([], 'message')
  for (let i = 1; i <= 4; i++) manager.tick(Date.now() + 11000 * i)
  await sending
  expect(manager.sent[0].error).toBe('timeout')
})
it('bounds active reads across concurrent submissions', async () => {
  const q = new TransferQueue()
  let active = 0,
    peak = 0
  await Promise.all(
    Array.from({ length: 12 }, () =>
      q.run(async () => {
        peak = Math.max(peak, ++active)
        await Promise.resolve()
        active--
      }),
    ),
  )
  expect(peak).toBe(4)
})
it('reserves control capacity and chooses the least busy data channel', () => {
  const channels = [0, 11, 5].map(
    bufferedAmount =>
      ({ readyState: 'open', bufferedAmount }) as RTCDataChannel,
  )
  expect(chooseChannel(channels)).toBe(channels[2])
  expect(chooseChannel(channels, true)).toBe(channels[0])
})
it('reassembles early legacy chunks across newly opened channels', () => {
  const { manager, channel } = setup()
  const input = { ...channel, protocol: '' } as RTCDataChannel
  manager.bind(input)
  const emit = (frame: Uint8Array) =>
    input.onmessage?.(new MessageEvent('message', { data: frame.buffer }))
  emit(FileProtocol.encodeFileChunk('x', 0, new ArrayBuffer(1)))
  manager.bind({ ...input, label: 'fileTransfer1' } as RTCDataChannel)
  for (const [k, v] of [
    ['t', 'TRANSFER_TYPE_FILE'],
    ['n', 'test'],
    ['s', '1'],
    ['i', 'x'],
  ])
    emit(FileProtocol.encodeMetaMessage(k, v))
  expect(manager.received[0].success).toBe(true)
  manager.clear()
})

it('pauses a blocked file, resumes and cancels without sending stale bytes', async () => {
  const { manager, channel, reply } = setup()
  channel.bufferedAmount = cfg.maxBufferedAmount + 1
  const sending = manager.send([new File(['abc'], 'paused')])
  reply('ready')
  await vi.waitFor(() => expect(manager.sent[0].state).toBe('sending'))
  const item = manager.sent[0]
  manager.pause(item)
  expect(item.state).toBe('paused')
  manager.tick(Date.now() + 50000)
  manager.pause(item)
  expect(item.state).toBe('sending')
  manager.cancel(item, true)
  await sending
  expect(item.state).toBe('cancelled')
  expect(item.progress).toBe(0)
})
it('retains a failed source for explicit retry with a new ID', async () => {
  const { manager, reply } = setup()
  const first = manager.send([new File(['data'], 'retry')])
  const original = manager.sent[0]
  reply('failed')
  await first
  const attempt = manager.retry(original)
  expect(manager.sent[0].id).not.toBe(original.id)
  reply('ready')
  await attempt
  reply('ack')
  expect(manager.sent[0].success).toBe(true)
  manager.clear()
})
