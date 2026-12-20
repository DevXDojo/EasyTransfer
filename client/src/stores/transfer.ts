import { defineStore } from 'pinia'
import { watch, onScopeDispose } from 'vue'
import { useConnectStore } from './connect'
import { TransferManager, type Item } from '@/services/transfer/TransferManager'
import { playNotificationSound } from '@/utils/soundNotification'
export const useTransferStore = defineStore('transfer', () => {
  const conn = useConnectStore()
  const manager = new TransferManager(
    () => conn.sendChannels.slice(0, conn.channelLimit),
    playNotificationSound,
  )
  watch(
    () => conn.peerConnection,
    (pc, old) => {
      if (old) {
        old.ondatachannel = null
        manager.disconnect()
      }
      if (pc) pc.ondatachannel = e => manager.bind(e.channel)
    },
    { immediate: true, flush: 'sync' },
  )
  const timer = window.setInterval(() => manager.tick(), 2000)
  onScopeDispose(() => {
    window.clearInterval(timer)
    manager.disconnect()
    manager.clear()
  })
  return {
    uploadFileItems: manager.sent,
    downloadFileItems: manager.received,
    sendFiles: (files: File[]) => manager.send(files),
    sendText: (text: string) => manager.send([], text),
    pause: (item: Item) => manager.pause(item),
    cancel: (item: Item, outgoing: boolean) => manager.cancel(item, outgoing),
    retry: (item: Item) => manager.retry(item),
    clear: () => manager.clear(),
  }
})
