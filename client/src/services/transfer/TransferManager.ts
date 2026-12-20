import {
  ReceiveStream,
  encodeFrame,
  streamId,
  savePicker,
  diskThreshold,
  windowSize,
} from './StreamFile'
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
  | 'selecting'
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
  readonly sequence: number
  completedAt?: number
  speed: number
  error?: string
  disk?: boolean
  resumable?: boolean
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
  stream?: ReceiveStream
  confirmed: number
  closing?: boolean
  waiters: Set<() => void>
}

function display(
  { id, name, size, type, version }: Header,
  state: State,
  sequence: number,
): Item {
  return reactive({
    id,
    version,
    name,
    size,
    type,
    state,
    sequence,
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
    confirmed: 0,
    waiters: new Set(),
    bytes: 0,
    chunks: [],
    last: Date.now(),
    updated: 0,
    attempts: 0,
  }
}
function waitForSignal(job: Task) {
  return new Promise<void>(resolve => job.waiters.add(resolve))
}
function wake(job: Task) {
  for (const resume of job.waiters) resume()
  job.waiters.clear()
}
function progress(job: Task, count: number) {
  job.last = Date.now()
  job.attempts = 0
  job.bytes += count
  if (
    job.item.state === 'paused' ||
    job.last - job.updated >= 80 ||
    job.bytes === job.item.size
  ) {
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
  private partials = new Map<
    string,
    { stream: ReceiveStream; expires: number }
  >()
  private sources = new Map<string, File>()
  private outgoing = new Map<string, Task>()
  private incoming = new Map<string, Task>()
  private queue = new TransferQueue()
  private pending: Partial<Header> = {}
  private early = new Map<string, ArrayBuffer[]>()
  private earlyCount = 0
  private incomingControl?: RTCDataChannel
  private version = 0
  private session = 0
  private sequence = 0

  constructor(
    private channels: () => RTCDataChannel[],
    private notify: () => void,
  ) {}
  bind(channel: RTCDataChannel) {
    if (channel.label === 'fileTransfer0' || !this.incomingControl) {
      this.incomingControl = channel
      this.version =
        channel.protocol === 'et/4'
          ? window.crypto.subtle
            ? 4
            : 2
          : channel.protocol === 'et/2'
            ? 2
            : 1
    }
    channel.binaryType = 'arraybuffer'
    const session = this.session
    channel.onmessage = e => {
      if (session !== this.session) return
      try {
        if (typeof e.data === 'string') {
          const msg = parseControl(e.data)
          if (msg?.kind === 'meta') this.start(msg, channel, true)
          else if (msg?.kind === 'cancel') this.stop(this.incoming, msg.id)
          else if (msg?.kind === 'pause' || msg?.kind === 'resume') {
            const job = this.incoming.get(msg.id)
            if (job && ['paused', 'receiving'].includes(job.item.state)) {
              job.item.progress = job.bytes
              job.updated = 0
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
        const id = streamId(e.data)
        if (id) {
          this.streamChunk(id, e.data)
          return
        }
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
    if (
      this.incoming.size >= 32 ||
      this.incoming.has(h.id) ||
      (h.version === 4 && this.version !== 4)
    )
      return
    const previous = this.received.find(i => i.id === h.id)
    const partial = this.partials.get(h.id)
    if (previous) {
      if (
        previous.size !== h.size ||
        previous.name !== h.name ||
        previous.version !== h.version
      )
        return
      if (previous.success && modern && h.version === 4) {
        signal(channel, {
          kind: 'ready',
          id: h.id,
          next: Math.ceil(h.size / cfg.chunkSize),
        })
        signal(channel, { kind: 'ack', id: h.id })
        return
      }
      if (!h.version || previous.state !== 'failed') return
    }
    const item = previous ?? display(h, 'receiving', ++this.sequence)
    item.state = 'receiving'
    item.error = undefined
    item.resumable = false
    const job = task(item, channel, modern)
    this.incoming.set(h.id, job)
    if (!previous) this.received.unshift(item)
    if (item.type === TEXT || !item.size) {
      this.finish(job)
      return
    }
    if (h.version === 4) {
      if (partial) {
        this.partials.delete(h.id)
        this.openStream(job, partial.stream)
      } else if (h.size > diskThreshold) {
        if (!savePicker && h.size > 1024 ** 3) {
          this.reject(job, 'unsupported')
          return
        }
        item.state = 'selecting'
        signal(channel, { kind: 'select', id: h.id })
      } else this.openStream(job, new ReceiveStream(h.size))
      return
    }
    if (modern) signal(channel, { kind: 'ready', id: h.id })
    const early = this.early.get(h.id) ?? []
    this.early.delete(h.id)
    this.earlyCount -= early.length
    for (const bytes of early) this.chunk(bytes)
  }
  private openStream(job: Task, stream: ReceiveStream) {
    job.stream = stream
    job.item.disk = stream.onDisk
    job.bytes = job.item.progress = stream.offset
    job.item.state = 'receiving'
    job.last = Date.now()
    signal(job.channel, { kind: 'ready', id: job.item.id, next: stream.next })
    if (stream.offset === job.item.size) void this.closeStream(job, stream)
  }
  async save(item: Item) {
    const job = this.incoming.get(item.id)
    if (!job || item.state !== 'selecting' || job.stream) return
    item.state = 'waiting'
    try {
      const handle = await savePicker?.({
        suggestedName: item.name.split(/[/\\]/).pop() || 'download',
      })
      const disk = await handle?.createWritable()
      if (this.incoming.get(item.id) !== job) {
        await disk?.abort()
        return
      }
      this.openStream(job, new ReceiveStream(item.size, disk))
    } catch {
      if (this.incoming.get(item.id) === job) item.state = 'selecting'
    }
  }
  private reject(job: Task, reason: string) {
    if (this.incoming.get(job.item.id) !== job) return
    this.fail(this.incoming, job.item.id, reason)
    signal(job.channel, { kind: 'failed', id: job.item.id })
  }
  private streamChunk(id: string, frame: ArrayBuffer) {
    const job = this.incoming.get(id)
    const stream = job?.stream
    if (!job || !stream || job.closing) return
    void stream
      .accept(frame, bytes => {
        if (this.incoming.get(id) !== job) return
        progress(job, bytes)
        if (stream.next % 8 === 0)
          signal(job.channel, { kind: 'commit', id, next: stream.next })
      })
      .then(() => {
        if (this.incoming.get(id) === job && stream.offset === job.item.size)
          void this.closeStream(job, stream)
      })
      .catch(err =>
        this.reject(
          job,
          err instanceof Error && err.message === 'integrity'
            ? 'integrity'
            : 'write',
        ),
      )
  }
  private async closeStream(job: Task, stream: ReceiveStream) {
    if (job.closing) return
    job.closing = true
    try {
      const blob = await stream.finish()
      if (this.incoming.get(job.item.id) !== job) return
      if (blob) job.item.url = URL.createObjectURL(blob)
      this.finish(job)
    } catch {
      this.reject(job, 'write')
    }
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
    if (job.item.version === 4 || job.chunks[index]) return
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
    if (item.type === FILE && !job.stream)
      item.url = URL.createObjectURL(
        new Blob(job.chunks, {
          type: item.name.endsWith('.svg') ? 'image/svg+xml' : '',
        }),
      )
    job.chunks = []
    item.progress = item.size
    item.completedAt = Date.now()
    item.state = 'complete'
    item.success = true
    this.incoming.delete(item.id)
    if (job.modern) signal(channel, { kind: 'ack', id: item.id })
    if (item.type === FILE) this.notify()
  }
  async send(files: File[], text?: string, resumeId?: string) {
    const tasks: Promise<void>[] = []
    for (const file of text === undefined ? files : [undefined]) {
      const h: Header = {
        id: resumeId ?? newId(),
        version: this.version === 4 && file ? 4 : undefined,
        type: file ? FILE : TEXT,
        name: file?.webkitRelativePath || file?.name || text || '',
        size: file?.size ?? text?.length ?? 0,
      }
      const item = display(h, 'queued', ++this.sequence)
      this.sent.unshift(item)
      const channel = this.channels()[0]
      if (
        !validHeader(h) ||
        !channel ||
        channel.readyState !== 'open' ||
        (!h.size && this.version < 2)
      ) {
        item.state = 'failed'
        if (file && validHeader(h)) this.sources.set(h.id, file)
        item.error = !validHeader(h) || !h.size ? 'size' : 'disconnected'
        continue
      }
      const job = task(item, channel, this.version >= 2)
      job.file = file
      this.outgoing.set(h.id, job)
      tasks.push(
        this.queue
          .run(() => this.launch(job, h))
          .catch(() => this.readFailed(job)),
      )
    }
    await Promise.all(tasks)
  }
  private readFailed(job: Task) {
    if (this.outgoing.get(job.item.id) !== job) return
    this.fail(this.outgoing, job.item.id, 'read')
    if (job.modern) signal(job.channel, { kind: 'failed', id: job.item.id })
  }
  private async launch(job: Task, h: Header) {
    const { channel, item } = job
    if (this.outgoing.get(item.id) !== job) return
    item.state = 'waiting'
    job.last = Date.now()
    const session = this.session
    for (const c of this.channels())
      c.onmessage = e => {
        if (session === this.session) this.reply(e.data)
      }
    if (job.modern) {
      signal(channel, { kind: 'meta', ...h })
      while (this.outgoing.get(h.id) === job && !job.ready)
        await waitForSignal(job)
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
    if (this.outgoing.get(h.id) !== job) return
    item.state = 'sending'
    if (job.file) {
      for (let i = job.confirmed; i < Math.ceil(h.size / cfg.chunkSize); i++) {
        if (!(await this.sendChunk(job, i, false))) return
      }
    }
    if (this.outgoing.get(h.id) !== job) return
    item.state = job.modern ? 'waiting' : 'unconfirmed'
    job.last = Date.now()
  }
  private async sendChunk(job: Task, index: number, retry: boolean) {
    const offset = index * cfg.chunkSize
    if (!job.file || offset >= job.file.size) return false
    const data = await job.file
      .slice(offset, offset + cfg.chunkSize)
      .arrayBuffer()
    const frame =
      job.item.version === 4
        ? await encodeFrame(job.item.id, index, data)
        : Wire.encodeFileChunk(job.item.id, index, data)
    while (this.outgoing.get(job.item.id) === job) {
      if (
        job.item.version === 4 &&
        !retry &&
        index >= job.confirmed + windowSize
      ) {
        await waitForSignal(job)
        continue
      }
      if (job.item.state === 'paused') {
        await waitForSignal(job)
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
        if (msg.kind === 'select' && !job.ready) job.item.state = 'selecting'
        if (msg.kind === 'ready' && !job.ready) {
          const next = msg.next ?? 0
          if (
            next > Math.ceil(job.item.size / cfg.chunkSize) ||
            (next > 0 && job.item.version !== 4)
          )
            return
          job.ready = true
          wake(job)
          job.last = Date.now()
          job.confirmed = next
          job.bytes = job.item.progress = Math.min(
            next * cfg.chunkSize,
            job.item.size,
          )
        }
        if (
          msg.kind === 'commit' &&
          job.item.version === 4 &&
          msg.next &&
          msg.next > job.confirmed &&
          msg.next <= Math.ceil(job.bytes / cfg.chunkSize)
        ) {
          job.confirmed = msg.next
          wake(job)
          job.last = Date.now()
        }
        if (msg.kind === 'failed') this.fail(this.outgoing, msg.id, 'peer')
        if (
          msg.kind === 'ack' &&
          (job.item.type === TEXT || job.bytes === job.item.size)
        ) {
          job.item.progress = job.item.size
          job.item.completedAt = Date.now()
          job.item.state = 'complete'
          job.item.success = true
          if (job.file) job.item.url = URL.createObjectURL(job.file)
          this.outgoing.delete(msg.id)
          wake(job)
        }
      } else if (data instanceof ArrayBuffer) {
        const msg = Wire.parseMessage(data)
        if (msg.type !== 'retry' || typeof msg.data !== 'string') return
        const retry = Wire.parseRetryData(msg.data)
        const job = retry && this.outgoing.get(retry.fileId)
        if (!job || !retry || (job.modern && !job.ready)) return
        if (job.attempts++ >= cfg.maxRetries) return
        void this.queue
          .run(async () => {
            for (const i of new Set(retry.missingChunks)) {
              if (this.outgoing.get(job.item.id) !== job) break
              if (i * cfg.chunkSize < job.bytes)
                await this.sendChunk(job, i, true)
            }
          })
          .catch(() => this.readFailed(job))
      }
    } catch {
      /* Ignore invalid replies. */
    }
  }
  tick(now = Date.now()) {
    for (const [id, saved] of this.partials) {
      if (saved.expires <= now) {
        saved.stream.abort()
        this.partials.delete(id)
        const item = this.received.find(i => i.id === id)
        if (item) item.resumable = false
      }
    }
    for (const jobs of [this.outgoing, this.incoming]) {
      for (const [id, job] of jobs) {
        if (
          job.item.state === 'selecting' ||
          (jobs === this.incoming && job.item.state === 'waiting') ||
          job.closing ||
          job.item.state === 'paused' ||
          job.item.state === 'queued' ||
          now - job.last < cfg.timeoutMs
        )
          continue
        if (
          job.attempts++ >= cfg.maxRetries ||
          job.channel.readyState !== 'open'
        ) {
          if (job.item.state === 'unconfirmed') {
            jobs.delete(id)
            wake(job)
          } else this.fail(jobs, id, 'timeout')
          continue
        }
        job.last = now
        try {
          if (jobs === this.incoming) {
            const missingChunks: number[] = job.stream ? [job.stream.next] : []
            for (
              let i = 0;
              !job.stream &&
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
    wake(job)
    job.item.state = 'failed'
    job.item.error = reason
    if (job.file) this.sources.set(id, job.file)
    if (
      job.item.version === 4 &&
      (reason === 'disconnected' || reason === 'timeout') &&
      !job.closing
    ) {
      job.item.resumable = true
      if (job.stream)
        this.partials.set(id, {
          stream: job.stream,
          expires: Date.now() + 900000,
        })
    } else job.stream?.abort()
    job.chunks = []
  }
  pause(item: Item) {
    const job = this.outgoing.get(item.id)
    if (!job || !['paused', 'sending'].includes(item.state)) return
    const paused = item.state === 'paused'
    job.last = Date.now()
    job.updated = 0
    item.progress = job.bytes
    item.state = paused ? 'sending' : 'paused'
    if (paused) wake(job)
    if (job.modern)
      signal(job.channel, { kind: paused ? 'resume' : 'pause', id: item.id })
  }
  private stop(jobs: Map<string, Task>, id: string) {
    const job = jobs.get(id)
    if (!job) return
    jobs.delete(id)
    wake(job)
    job.chunks = []
    job.stream?.abort()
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
    if ((item.type === FILE && !file) || !this.sent.includes(item)) return
    this.sources.delete(item.id)
    this.sent.splice(this.sent.indexOf(item), 1)
    return file
      ? this.send(
          [file],
          undefined,
          item.resumable && this.version === 4 ? item.id : undefined,
        )
      : this.send([], item.name)
  }
  disconnect() {
    this.session++
    for (const jobs of [this.outgoing, this.incoming])
      for (const id of jobs.keys()) this.fail(jobs, id, 'disconnected')
    this.pending = {}
    this.early.clear()
    this.earlyCount = 0
    this.version = 0
    this.incomingControl = undefined
  }
  clear(outgoing?: boolean) {
    for (const items of outgoing === undefined
      ? [this.sent, this.received]
      : [outgoing ? this.sent : this.received])
      for (const item of [...items]) {
        if (this.outgoing.has(item.id) || this.incoming.has(item.id)) continue
        this.partials.get(item.id)?.stream.abort()
        this.partials.delete(item.id)
        this.sources.delete(item.id)
        if (item.url) URL.revokeObjectURL(item.url)
        items.splice(items.indexOf(item), 1)
      }
  }
}
