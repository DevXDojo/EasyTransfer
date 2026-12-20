import { beforeEach, it, expect, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useConnectStore } from '@/stores/connect'
import { useTransferStore } from '@/stores/transfer'

import { FileProtocol } from '@/utils/fileProtocol'

beforeEach(() => {
  setActivePinia(createPinia())
})
it('keeps equal-sized files matched after skipping an empty file', async () => {
  const conn = useConnectStore()
  const pc = {} as RTCPeerConnection
  conn.peerConnection = pc
  const receive = useTransferStore()
  const input = { readyState: 'open' } as RTCDataChannel
  pc.ondatachannel?.({ channel: input } as RTCDataChannelEvent)
  const send = vi.fn((data: Uint8Array) =>
    input.onmessage?.(new MessageEvent('message', { data: data.buffer })),
  )
  conn.sendChannels = [
    {
      readyState: 'open',
      bufferedAmount: 0,
      send,
    } as unknown as RTCDataChannel,
  ]
  conn.channelLimit = 1
  const urls = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:test')
  try {
    await useTransferStore().sendFiles([
      new File([], 'empty'),
      new File(['one'], 'A'),
      new File(['two'], 'B'),
    ])
    expect(
      receive.downloadFileItems.map(item => [item.name, item.success]),
    ).toEqual([
      ['B', true],
      ['A', true],
    ])
    expect(
      await Promise.all(urls.mock.calls.map(([file]) => (file as Blob).text())),
    ).toEqual(['one', 'two'])
  } finally {
    urls.mockRestore()
  }
})
it('rejects indexes that would wrap in the original wire format', () => {
  expect(() =>
    FileProtocol.encodeFileChunk('a', 65536, new ArrayBuffer(1)),
  ).toThrow(RangeError)
})
