import { reactive } from 'vue'
import { FileProtocol as Wire } from '@/utils/fileProtocol'
import { TRANSFER_CONFIG as cfg } from '@/config/transferConfig'
import {
  FILE,
  TEXT,
  newId,
  parseControl,
  validHeader,
  type Header,
  type Control,
} from './wire'
import { chooseChannel, TransferQueue, waitForDrain } from './TransferQueue'
import type { ItemDisplayProps } from '@/types'

export type State =
  | 'queued'
  | 'sending'
  | 'waiting'
  | 'receiving'
  | 'complete'
  | 'failed'
  | 'paused'
  | 'cancelled'
  | 'unconfirmed'
export interface Item extends Header, Omit<ItemDisplayProps, 'type'> {
  state: State
  speed: number
  error?: string
}
interface Task {
  item: Item
  channel: RTCDataChannel
  file?: File
  chunks: ArrayBuffer[]
  bytes: number
  last: number
  updated: number
  attempts: number
  modern: boolean
  ready: boolean
}

function display({ id, name, size, type }: Header, state: State): Item {
  return reactive({
    id,
    name,
    size,
    type,
    state,
    progress: 0,
    url: '',
    success: false,
    speed: 0,
  })
}
function task(item: Item, channel: RTCDataChannel, modern: boolean): Task {
  return {
    item,
    channel,
    modern,
    ready: false,
    bytes: 0,
    chunks: [],
    last: Date.now(),
    updated: 0,
    attempts: 0,
  }
}
function progress(job: Task, count: number) {
  job.last = Date.now()
  job.attempts = 0
  job.bytes += count
  if (job.last - job.updated >= 80 || job.bytes === job.item.size) {
    if (job.updated && job.last > job.updated)
      job.item.speed = Math.round(
        ((job.bytes - job.item.progress) * 1000) / (job.last - job.updated),
      )
    job.item.progress = job.bytes
    job.updated = job.last
  }
}
function signal(channel: RTCDataChannel, packet: Control) {
  if (channel.readyState !== 'open') return
  channel.send(JSON.stringify(packet))
}

export class TransferManager {
  readonly sent = reactive<Item[]>([])
  readonly received = reactive<Item[]>([])
  private sources = new Map<string, File>()
  private outgoing = new Map<string, Task>()
  private incoming = new Map<string, Task>()
  private queue = new TransferQueue()
  private pending: Partial<Header> = {}
  private early = new Map<string, ArrayBuffer[]>()
  private earlyCount = 0
  private incomingControl?: RTCDataChannel
  private version = 0

  constructor(
    private channels: () => RTCDataChannel[],
    private notify: () => void,
  ) {}
  bind(channel: RTCDataChannel) {
    if (channel.label === 'fileTransfer0' || !this.incomingControl) {
      this.incomingControl = channel
      this.version = channel.protocol === 'et/2' ? 2 : 1
    }
    channel.binaryType = 'arraybuffer'
    channel.onmessage = e => {
      try {
        if (typeof e.data === 'string') {
          const msg = parseControl(e.data)
          if (msg?.kind === 'meta') this.start(msg, channel, true)
          else if (msg?.kind === 'cancel') this.stop(this.incoming, msg.id)
          else if (msg?.kind === 'pause' || msg?.kind === 'resume') {
            const job = this.incoming.get(msg.id)
            if (job) {
              job.item.state = msg.kind === 'pause' ? 'paused' : 'receiving'
              job.last = Date.now()
            }
          } else if (msg?.kind === 'probe') {
            const item = this.received.find(i => i.id === msg.id)
            if (item?.success) signal(channel, { kind: 'ack', id: msg.id })
            else if (!this.incoming.has(msg.id))
              signal(channel, { kind: 'failed', id: msg.id })
          } else if (msg?.kind === 'failed')
            this.fail(this.incoming, msg.id, 'peer')
          return
        }
        if (!(e.data instanceof ArrayBuffer) || e.data.byteLength > 65536)
          return
        const msg = Wire.parseMessage(e.data)
        if (msg.type === 'meta' && typeof msg.data === 'string')
          this.legacyMeta(msg.data, channel)
        else if (msg.type === 'content') this.chunk(e.data)
      } catch {
        /* Discard malformed frames without changing transfer state. */
      }
    }
  }
  private legacyMeta(raw: string, channel: RTCDataChannel) {
    const value = raw.slice(1)
    switch (raw[0]) {
      case 't':
        this.pending = value === FILE || value === TEXT ? { type: value } : {}
        break
      case 'n':
        this.pending.name = value
        break
      case 's':
        this.pending.size = Number(value)
        break
      case 'i': {
        const meta = { ...this.pending, id: value }
        this.pending = {}
        if (validHeader(meta)) this.start(meta, channel, false)
      }
    }
  }
  private start(h: Header, channel: RTCDataChannel, modern: boolean) {
    if (this.incoming.size >= 32 || this.received.some(i => i.id === h.id))
      return
    const item = display(h, 'receiving')
    const job = task(item, channel, modern)
    this.incoming.set(h.id, job)
    this.received.unshift(item)
    if (item.type === TEXT || !item.size) {
      this.finish(job)
      return
    }
    if (modern) signal(channel, { kind: 'ready', id: h.id })
    const early = this.early.get(h.id) ?? []
    this.early.delete(h.id)
    this.earlyCount -= early.length
    for (const bytes of early) this.chunk(bytes)
  }
  private chunk(bytes: ArrayBuffer) {
    const { fileId, chunkIndex: index, data } = Wire.parseFileChunk(bytes)
    const job = this.incoming.get(fileId)
    if (!job) {
      if (
        this.version === 1 &&
        this.earlyCount < 32 &&
        !this.received.some(i => i.id === fileId)
      ) {
        const held = this.early.get(fileId) ?? []
        held.push(bytes)
        this.early.set(fileId, held)
        this.earlyCount++
      }
      return
    }
    if (job.chunks[index]) return
    const expected = Math.min(
      cfg.chunkSize,
      job.item.size - index * cfg.chunkSize,
    )
    if (data.byteLength !== expected || expected <= 0) return
    job.chunks[index] = data
    progress(job, data.byteLength)
    if (job.bytes === job.item.size) this.finish(job)
  }
  private finish(job: Task) {
    const { item, channel } = job
    if (item.type === FILE)
      item.url = URL.createObjectURL(
        new Blob(job.chunks, {
          type: item.name.endsWith('.svg') ? 'image/svg+xml' : '',
        }),
      )
    job.chunks = []
    item.progress = item.size
    item.state = 'complete'
    item.success = true
    this.incoming.delete(item.id)
    if (job.modern) signal(channel, { kind: 'ack', id: item.id })
    if (item.type === FILE) this.notify()
  }
  async send(files: File[], text?: string) {
    const tasks: Promise<void>[] = []
    for (const file of text === undefined ? files : [undefined]) {
      const h: Header = {
        id: newId(),
        type: file ? FILE : TEXT,
        name: file?.webkitRelativePath || file?.name || text || '',
        size: file?.size ?? text?.length ?? 0,
      }
      const item = display(h, 'queued')
      this.sent.unshift(item)
      const channel = this.channels()[0]
      if (
        !validHeader(h) ||
        !channel ||
        channel.readyState !== 'open' ||
        (!h.size && this.version < 2)
      ) {
        item.state = 'failed'
        item.error = !validHeader(h) || !h.size ? 'size' : 'disconnected'
        continue
      }
      const job = task(item, channel, this.version >= 2)
      job.file = file
      this.outgoing.set(h.id, job)
      tasks.push(
        this.queue
          .run(() => this.launch(job, h))
          .catch(() => this.fail(this.outgoing, h.id, 'read')),
      )
    }
    await Promise.all(tasks)
  }
  private async launch(job: Task, h: Header) {
    const { channel, item } = job
    if (!this.outgoing.has(item.id)) return
    item.state = 'waiting'
    job.last = Date.now()
    for (const c of this.channels()) c.onmessage = e => this.reply(e.data)
    if (job.modern) {
      signal(channel, { kind: 'meta', ...h })
      while (this.outgoing.has(h.id) && !job.ready)
        await new Promise(resolve => window.setTimeout(resolve, 20))
    } else {
      for (const [key, value] of [
        ['t', h.type],
        ['n', h.name],
        ['s', String(h.size)],
        ['i', h.id],
      ]) {
        channel.send(Wire.encodeMetaMessage(key, value))
      }
    }
    if (!this.outgoing.has(h.id)) return
    item.state = 'sending'
    if (job.file) {
      for (let i = 0; i < Math.ceil(h.size / cfg.chunkSize); i++) {
        if (!(await this.sendChunk(job, i, false))) return
      }
    }
    if (!this.outgoing.has(h.id)) return
    item.state = job.modern ? 'waiting' : 'unconfirmed'
    job.last = Date.now()
  }
  private async sendChunk(job: Task, index: number, retry: boolean) {
    const offset = index * cfg.chunkSize
    if (!job.file || offset >= job.file.size) return false
    const data = await job.file
      .slice(offset, offset + cfg.chunkSize)
      .arrayBuffer()
    const frame = Wire.encodeFileChunk(job.item.id, index, data)
    while (this.outgoing.has(job.item.id)) {
      if (job.item.state === 'paused') {
        await new Promise(resolve => window.setTimeout(resolve, 100))
        continue
      }
      const channels = this.channels()
      const channel = chooseChannel(channels, !job.modern)
      if (channel) {
        channel.send(frame)
        if (!retry) progress(job, data.byteLength)
        return true
      }
      await waitForDrain(channels)
    }
    return false
  }
  private reply(data: unknown) {
    try {
      if (typeof data === 'string') {
        const msg = parseControl(data)
        const job = msg && this.outgoing.get(msg.id)
        if (!job || !msg || !job.modern) return
        if (msg.kind === 'cancel') this.stop(this.outgoing, msg.id)
        if (msg.kind === 'ready') job.ready = true
        if (msg.kind === 'failed') this.fail(this.outgoing, msg.id, 'peer')
        if (
          msg.kind === 'ack' &&
          (job.item.type === TEXT || job.bytes === job.item.size)
        ) {
          job.item.progress = job.item.size
          job.item.state = 'complete'
          job.item.success = true
          if (job.file) job.item.url = URL.createObjectURL(job.file)
          this.outgoing.delete(msg.id)
        }
      } else if (data instanceof ArrayBuffer) {
        const msg = Wire.parseMessage(data)
        if (msg.type !== 'retry' || typeof msg.data !== 'string') return
        const retry = Wire.parseRetryData(msg.data)
        const job = retry && this.outgoing.get(retry.fileId)
        if (
          !job ||
          !retry ||
          !Array.isArray(retry.missingChunks) ||
          retry.missingChunks.length > 65536
        )
          return
        if (job.attempts++ >= cfg.maxRetries) return
        void this.queue
          .run(async () => {
            for (const i of new Set(retry.missingChunks)) {
              if (
                Number.isSafeInteger(i) &&
                i >= 0 &&
                this.outgoing.has(job.item.id)
              )
                await this.sendChunk(job, i, true)
            }
          })
          .catch(() => this.fail(this.outgoing, job.item.id, 'read'))
      }
    } catch {
      /* Ignore invalid replies. */
    }
  }
  tick(now = Date.now()) {
    for (const jobs of [this.outgoing, this.incoming]) {
      for (const [id, job] of jobs) {
        if (
          job.item.state === 'paused' ||
          job.item.state === 'queued' ||
          now - job.last < cfg.timeoutMs
        )
          continue
        if (
          job.attempts++ >= cfg.maxRetries ||
          job.channel.readyState !== 'open'
        ) {
          if (job.item.state === 'unconfirmed') jobs.delete(id)
          else this.fail(jobs, id, 'timeout')
          continue
        }
        job.last = now
        try {
          if (jobs === this.incoming) {
            const missingChunks: number[] = []
            for (
              let i = 0;
              i < Math.ceil(job.item.size / cfg.chunkSize) &&
              missingChunks.length < 512;
              i++
            )
              if (!job.chunks[i]) missingChunks.push(i)
            job.channel.send(
              Wire.encodeRetryMessage({
                fileId: id,
                fileName: '',
                missingChunks,
              }),
            )
          } else if (job.modern) signal(job.channel, { kind: 'probe', id })
        } catch {
          this.fail(jobs, id, 'disconnected')
        }
      }
    }
  }
  private fail(jobs: Map<string, Task>, id: string, reason: string) {
    const job = jobs.get(id)
    if (!job) return
    jobs.delete(id)
    job.item.state = 'failed'
    job.item.error = reason
    if (job.file) this.sources.set(id, job.file)
    job.chunks = []
  }
  pause(item: Item) {
    const job = this.outgoing.get(item.id)
    if (!job || !['paused', 'sending'].includes(item.state)) return
    const paused = item.state === 'paused'
    job.last = Date.now()
    job.updated = 0
    item.state = paused ? 'sending' : 'paused'
    if (job.modern)
      signal(job.channel, { kind: paused ? 'resume' : 'pause', id: item.id })
  }
  private stop(jobs: Map<string, Task>, id: string) {
    const job = jobs.get(id)
    if (!job) return
    jobs.delete(id)
    job.chunks = []
    job.item.state = 'cancelled'
  }
  cancel(item: Item, outgoing: boolean) {
    const jobs = outgoing ? this.outgoing : this.incoming
    const job = jobs.get(item.id)
    this.stop(jobs, item.id)
    if (job?.modern) signal(job.channel, { kind: 'cancel', id: item.id })
  }
  retry(item: Item) {
    if (item.state !== 'failed' || this.channels()[0]?.readyState !== 'open')
      return
    const file = this.sources.get(item.id)
    if (item.type === FILE && !file) return
    this.sources.delete(item.id)
    this.sent.splice(this.sent.indexOf(item), 1)
    return file ? this.send([file]) : this.send([], item.name)
  }
  disconnect() {
    for (const jobs of [this.outgoing, this.incoming])
      for (const id of jobs.keys()) this.fail(jobs, id, 'disconnected')
    this.pending = {}
    this.early.clear()
    this.earlyCount = 0
    this.version = 0
    this.incomingControl = undefined
  }
  clear() {
    for (const items of [this.sent, this.received])
      for (const item of [...items]) {
        if (this.outgoing.has(item.id) || this.incoming.has(item.id)) continue
        this.sources.delete(item.id)
        if (item.url) URL.revokeObjectURL(item.url)
        items.splice(items.indexOf(item), 1)
      }
  }
}
