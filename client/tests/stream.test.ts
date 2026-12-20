import { describe, expect, it, vi } from 'vitest'
import { TRANSFER_CONFIG as config } from '@/config/transferConfig'
import {
  ReceiveStream,
  encodeFrame,
  maxStreamSize,
  streamId,
  windowSize,
} from '@/services/transfer/StreamFile'
import {
  FILE,
  newId,
  parseControl,
  validHeader,
  maxSize,
} from '@/services/transfer/wire'
import { TransferManager } from '@/services/transfer/TransferManager'
import { FileProtocol } from '@/utils/fileProtocol'

const id = newId()
const { chunkSize } = config
const meta = {
  id,
  type: FILE,
  version: 4,
  name: 'large.bin',
  size: maxStreamSize,
} as const
const frame = async (index: number, size: number, byte = 0) =>
  (await encodeFrame(id, index, new Uint8Array(size).fill(byte).buffer)).buffer

describe('ET4 frame and control boundaries', () => {
  it.each([0, 65535, 65536, 0xffffffff])(
    'keeps the full sequence number %i',
    async index => {
      const packet = await frame(index, chunkSize)
      expect(streamId(packet)).toBe(id)
      expect(packet.byteLength).toBeLessThanOrEqual(65536)
      expect(new DataView(packet).getUint32(20)).toBe(index)
    },
  )
  it.each([-1, 0.2, 2 ** 32])('refuses out-of-range index %i', async index => {
    await expect(frame(index, 1)).rejects.toThrow(RangeError)
  })
  it('distinguishes protocol limits and checks identifiers', async () => {
    expect(validHeader(meta)).toBe(true)
    expect(validHeader({ ...meta, size: maxStreamSize + 1 })).toBe(false)
    expect(validHeader({ ...meta, id: 'a' })).toBe(false)
    expect(validHeader({ ...meta, version: undefined, size: maxSize })).toBe(
      true,
    )
    expect(
      validHeader({ ...meta, version: undefined, size: maxSize + 1 }),
    ).toBe(false)
    await expect(frame(0, chunkSize + 1)).rejects.toThrow(RangeError)
    await expect(encodeFrame('abc', 0, new ArrayBuffer(1))).rejects.toThrow(
      RangeError,
    )
    expect(streamId(new ArrayBuffer(1))).toBeUndefined()
  })
  it.each([-1, 0.1, 2 ** 32 + 1, '5', null])(
    'rejects a malformed receipt offset %s',
    next => {
      expect(
        parseControl(JSON.stringify({ id, kind: 'commit', next })),
      ).toBeUndefined()
      expect(
        FileProtocol.parseRetryData(
          JSON.stringify({ fileId: id, fileName: 'a', missingChunks: [next] }),
        ),
      ).toBeNull()
    },
  )
})

describe('verified file writes', () => {
  it('assembles in order, ignoring duplicates and preserving the short final frame', async () => {
    const stream = new ReceiveStream(chunkSize + 2)
    const onBytes = vi.fn()
    const last = await frame(1, 2, 46)
    await Promise.all([
      stream.accept(last, onBytes),
      stream.accept(last, onBytes),
    ])
    expect(stream.offset).toBe(0)
    await expect(stream.finish()).rejects.toThrow('incomplete')
    const first = await frame(0, chunkSize, 17)
    await stream.accept(first, onBytes)
    await stream.accept(first, onBytes)
    expect(onBytes.mock.calls).toEqual([[chunkSize], [2]])
    const file = await stream.finish()
    expect(file?.size).toBe(chunkSize + 2)
    const bytes = new Uint8Array(await file!.arrayBuffer())
    expect(bytes[chunkSize - 1]).toEqual(17)
    expect([...bytes.slice(-2)]).toEqual([46, 46])
  })
  it('rejects corruption without acknowledging or advancing the writer', async () => {
    const stream = new ReceiveStream(3)
    const onBytes = vi.fn()
    const bad = await frame(0, 3)
    new Uint8Array(bad)[24] ^= 1
    await expect(stream.accept(bad, onBytes)).rejects.toThrow('integrity')
    await stream.accept(await frame(0, 2), onBytes)
    expect(onBytes).not.toHaveBeenCalled()
    expect(stream.next).toBe(0)
    await stream.accept(await frame(0, 3), onBytes)
    expect(stream.offset).toBe(3)
  })
  it('waits for disk writes before acknowledging and never constructs a second blob', async () => {
    let release!: () => void
    const blocked = new Promise<void>(done => {
      release = done
    })
    const disk = {
      write: vi.fn(() => blocked),
      close: vi.fn(async () => {}),
      abort: vi.fn(async () => {}),
    }
    const stream = new ReceiveStream(chunkSize + 1, disk)
    const onBytes = vi.fn()
    await stream.accept(await frame(1, 1), onBytes)
    const pending = stream.accept(await frame(0, chunkSize), onBytes)
    await vi.waitFor(() => expect(disk.write).toHaveBeenCalledOnce())
    expect(stream.offset).toBe(0)
    expect(onBytes).not.toHaveBeenCalled()
    release()
    await pending
    expect(stream.onDisk).toBe(true)
    expect(await stream.finish()).toBeUndefined()
    expect(disk.write).toHaveBeenCalledTimes(2)
    expect(disk.close).toHaveBeenCalledOnce()
  })
  it('drops a valid frame outside the window and aborts a pending destination', async () => {
    const disk = {
      write: vi.fn(async () => {}),
      close: vi.fn(async () => {}),
      abort: vi.fn(async () => {}),
    }
    const stream = new ReceiveStream((windowSize + 1) * chunkSize, disk)
    const onBytes = vi.fn()
    await stream.accept(await frame(windowSize, chunkSize), onBytes)
    for (let i = 0; i < windowSize; i++)
      await stream.accept(await frame(i, chunkSize), onBytes)
    expect(stream.next).toBe(windowSize)
    stream.abort()
    await stream.accept(await frame(windowSize, chunkSize), onBytes)
    expect(disk.abort).toHaveBeenCalledOnce()
    expect(disk.write).toHaveBeenCalledTimes(windowSize)
    expect(disk.close).not.toHaveBeenCalled()
  })
  it('expires an interrupted stream and ignores messages from the old connection', () => {
    const manager = new TransferManager(() => [], vi.fn())
    const input = {
      readyState: 'open',
      label: 'fileTransfer0',
      protocol: 'et/4',
      send: vi.fn(),
    } as unknown as RTCDataChannel
    manager.bind(input)
    const offer = () =>
      input.onmessage?.(
        new MessageEvent('message', {
          data: JSON.stringify({ ...meta, kind: 'meta', size: 4 }),
        }),
      )
    offer()
    manager.disconnect()
    expect(manager.received[0].resumable).toBe(true)
    offer()
    expect(manager.received[0].state).toBe('failed')
    manager.tick(Date.now() + 15 * 60 * 1000 + 1)
    expect(manager.received[0].resumable).toBe(false)
    manager.clear()
    expect(manager.received).toHaveLength(0)
  })
})

it('reads the right bytes when resuming beyond 4 GiB', async () => {
  const next = Math.ceil(2 ** 32 / chunkSize)
  const offset = next * chunkSize
  const file = new File(['end'], 'sparse.bin')
  Object.defineProperty(file, 'size', { value: offset + 3 })
  const slice = vi.spyOn(file, 'slice').mockReturnValue(new Blob(['end']))
  const send = vi.fn()
  const channel = {
    readyState: 'open',
    label: 'fileTransfer0',
    protocol: 'et/4',
    bufferedAmount: 0,
    send,
  } as unknown as RTCDataChannel
  const manager = new TransferManager(() => [channel], vi.fn())
  manager.bind({ ...channel } as RTCDataChannel)
  const done = manager.send([file])
  const item = manager.sent[0]
  const reply = (kind: string) =>
    channel.onmessage?.(
      new MessageEvent('message', {
        data: JSON.stringify({ id: item.id, kind, next }),
      }),
    )
  reply('ready')
  await done
  expect(slice).toHaveBeenCalledOnce()
  expect(slice).toHaveBeenCalledWith(offset, offset + chunkSize)
  const packet = send.mock.calls[1][0] as Uint8Array<ArrayBuffer>
  expect(new DataView(packet.buffer).getUint32(20)).toBe(next)
  expect(new TextDecoder().decode(packet.subarray(24, -32))).toBe('end')
  expect(item.progress).toBe(offset + 3)
  expect(item.success).toBe(false)
  reply('ack')
  expect(item.success).toBe(true)
  manager.clear()
})
