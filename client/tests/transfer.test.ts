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

it('keeps active tasks before newer completed items in the shared history', async () => {
  const conn = useConnectStore()
  const pc = {} as RTCPeerConnection
  conn.peerConnection = pc
  const store = useTransferStore()
  const input = {
    readyState: 'open',
    protocol: 'et/4',
    label: 'fileTransfer0',
    send: vi.fn(),
  } as unknown as RTCDataChannel
  const output = {
    readyState: 'open',
    bufferedAmount: 0,
    send: vi.fn(),
  } as unknown as RTCDataChannel
  pc.ondatachannel?.({ channel: input } as RTCDataChannelEvent)
  conn.sendChannels = [output]
  const sending = store.sendFiles([new File(['x'], 'older')])
  input.onmessage?.(
    new MessageEvent('message', {
      data: JSON.stringify({
        kind: 'meta',
        type: 'TRANSFER_TYPE_TEXT',
        id: 'reply',
        name: 'later',
        size: 5,
      }),
    }),
  )
  const order = () =>
    store.transferItems.map(({ item, outgoing }) => [item.name, outgoing])
  expect(order()).toEqual([
    ['older', true],
    ['later', false],
  ])
  const first = store.transferItems
  first[0].item.progress = 1
  expect(store.transferItems).toBe(first)
  store.cancel(first[0].item, true)
  await sending
  expect(order()).toEqual([
    ['later', false],
    ['older', true],
  ])
  store.clear()
  expect(store.transferItems).toHaveLength(0)
  store.$dispose()
})
