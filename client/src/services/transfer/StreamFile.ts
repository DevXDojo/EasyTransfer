import { TRANSFER_CONFIG as config } from '@/config/transferConfig'

// ET4: magic, 128-bit transfer ID, uint32 sequence, payload, SHA-256 of all preceding bytes.
const magic = 0x45543400
const header = 24
const digest = 32
const { chunkSize } = config
export const windowSize = 32
export const diskThreshold = 128 * 1024 * 1024
export const maxStreamSize = chunkSize * 2 ** 32

export function streamId(frame: ArrayBuffer) {
  if (
    frame.byteLength < header + digest ||
    new DataView(frame).getUint32(0) !== magic
  )
    return
  return Array.from(new Uint8Array(frame, 4, 16), v =>
    v.toString(16).padStart(2, '0'),
  ).join('')
}

export async function encodeFrame(
  id: string,
  index: number,
  data: ArrayBuffer,
) {
  if (
    !/^[a-f0-9]{32}$/.test(id) ||
    !Number.isInteger(index) ||
    index < 0 ||
    index > 0xffffffff ||
    data.byteLength > chunkSize
  )
    throw new RangeError('Invalid frame')
  const frame = new Uint8Array(header + data.byteLength + digest)
  const view = new DataView(frame.buffer)
  view.setUint32(0, magic)
  for (let i = 0; i < 16; i++)
    frame[4 + i] = parseInt(id.slice(i * 2, i * 2 + 2), 16)
  view.setUint32(20, index)
  frame.set(new Uint8Array(data), header)
  const hash = await window.crypto.subtle.digest(
    'SHA-256',
    frame.subarray(0, -digest),
  )
  frame.set(new Uint8Array(hash), frame.length - digest)
  return frame
}

export interface Destination {
  write(chunk: Uint8Array<ArrayBuffer>): Promise<void>
  close(): Promise<void>
  abort(): Promise<void>
}
type Picker = (options: {
  suggestedName: string
}) => Promise<FileSystemFileHandle>
export const savePicker = (
  window as Window & { showSaveFilePicker?: Picker }
).showSaveFilePicker?.bind(window)

export class ReceiveStream {
  private blocks = new Map<number, Uint8Array<ArrayBuffer>>()
  private reserved = new Set<number>()
  private pieces: BlobPart[] = []
  private writing: Promise<void> = Promise.resolve()
  private stopped = false
  next = 0
  constructor(
    readonly size: number,
    private disk?: Destination,
  ) {}
  get offset() {
    return Math.min(this.size, this.next * chunkSize)
  }
  get onDisk() {
    return !!this.disk
  }

  // Hash in parallel, but commit in sequence. Duplicate and out-of-window frames never reach the writer.
  async accept(frame: ArrayBuffer, commit: (bytes: number) => void) {
    if (this.stopped || !streamId(frame)) return
    const index = new DataView(frame).getUint32(20)
    if (
      index < this.next ||
      index >= this.next + windowSize ||
      this.reserved.has(index)
    )
      return
    const length = Math.min(chunkSize, this.size - index * chunkSize)
    if (length <= 0 || frame.byteLength !== header + length + digest) return
    this.reserved.add(index)
    const bytes = new Uint8Array(frame)
    const hash = await window.crypto.subtle.digest(
      'SHA-256',
      bytes.subarray(0, -digest),
    )
    if (this.stopped) return
    if (
      !new Uint8Array(hash).every((b, i) => bytes[header + length + i] === b)
    ) {
      this.reserved.delete(index)
      throw new Error('integrity')
    }
    this.blocks.set(index, bytes.subarray(header, -digest))
    this.writing = this.writing.then(async () => {
      while (!this.stopped) {
        const chunk = this.blocks.get(this.next)
        if (!chunk) break
        if (this.disk) await this.disk.write(chunk)
        else this.pieces.push(chunk)
        if (this.stopped) return
        this.reserved.delete(this.next)
        this.blocks.delete(this.next++)
        commit(chunk.byteLength)
      }
    })
    await this.writing
  }

  async finish() {
    await this.writing
    if (this.stopped || this.offset !== this.size) throw new Error('incomplete')
    if (this.disk) {
      await this.disk.close()
      return
    }
    const blob = new Blob(this.pieces)
    this.pieces = []
    return blob
  }
  abort() {
    this.stopped = true
    this.blocks.clear()
    this.pieces = []
    this.reserved.clear()
    void this.disk?.abort().catch(() => undefined)
  }
}
