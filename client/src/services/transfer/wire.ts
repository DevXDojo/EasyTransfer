import type { TransferType } from '@/config/transferConfig'
import { TRANSFER_CONFIG as config } from '@/config/transferConfig'
export const FILE = 'TRANSFER_TYPE_FILE'
export const TEXT = 'TRANSFER_TYPE_TEXT'
export const maxSize = config.chunkSize * 65536
export interface Header {
  id: string
  name: string
  size: number
  type: TransferType
}
export type Signal =
  'ready' | 'ack' | 'probe' | 'failed' | 'pause' | 'resume' | 'cancel'
export type Control = ({ kind: 'meta' } & Header) | { kind: Signal; id: string }
export function validHeader(h: Partial<Header>): h is Header {
  if (
    typeof h.id !== 'string' ||
    !h.id ||
    h.id.length > 16384 ||
    typeof h.name !== 'string' ||
    !h.name
  )
    return false
  if (h.type === TEXT) return h.name.length === h.size && h.size <= 16384
  return (
    h.type === FILE &&
    h.name.length <= 1024 &&
    typeof h.size === 'number' &&
    Number.isSafeInteger(h.size) &&
    h.size >= 0 &&
    h.size <= maxSize
  )
}
export function parseControl(data: string): Control | undefined {
  if (data.length > 65536) return
  const value: Partial<Control> | null = JSON.parse(data)
  if (
    !value ||
    typeof value.id !== 'string' ||
    !value.id ||
    value.id.length > 64
  )
    return
  if (value.kind === 'meta' && validHeader(value))
    return { ...value, kind: 'meta' }
  if (
    value.kind === 'pause' ||
    value.kind === 'resume' ||
    value.kind === 'cancel' ||
    value.kind === 'ready' ||
    value.kind === 'ack' ||
    value.kind === 'probe' ||
    value.kind === 'failed'
  )
    return { kind: value.kind, id: value.id }
}
export function newId() {
  return Array.from(window.crypto.getRandomValues(new Uint8Array(16)), n =>
    n.toString(16).padStart(2, '0'),
  ).join('')
}
