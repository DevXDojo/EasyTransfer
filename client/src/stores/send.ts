import { ref, Ref } from 'vue'
import { defineStore, storeToRefs } from 'pinia'
import { useConnectStore } from '@/stores/connect'
import { ItemDisplayProps } from '@/types'
import { FileProtocol } from '@/utils/fileProtocol'
import { FileChunkManager } from '@/utils/fileChunk'
import type { SentFileInfo, RetryData } from '@/types/fileTransfer'

export const useSendStore = defineStore('send', () => {
  const connectStore = useConnectStore()
  const { sendChannels } = storeToRefs(connectStore)

  // State variables
  const uploadFileItems: Ref<ItemDisplayProps[]> = ref([])
  const sentFiles = new Map<string, SentFileInfo>()
  let chunkQueue: (ArrayBuffer | Uint8Array | string)[] = []
  // UI state management functions
  function addUploadFileItem(
    url: string,
    name: string,
    size: number,
    progress: number,
    type: string,
  ) {
    uploadFileItems.value.push({
      url,
      name,
      size,
      progress,
      type,
    })
    uploadFileItems.value = [...uploadFileItems.value] // trigger reactivity
  }

  async function updateFileItemAttirbute<K extends keyof ItemDisplayProps>(
    index: number,
    key: K,
    value: ItemDisplayProps[K],
  ) {
    uploadFileItems.value[index][key] = value
    uploadFileItems.value = [...uploadFileItems.value] // trigger reactivity
  }

  // Initialize send channel event listening
  for (let i = 0; i < sendChannels.value.length; i++) {
    sendChannels.value[i].onbufferedamountlow = async () => {
      await processQueue()
    }

    // Listen for retry requests from receiver
    sendChannels.value[i].onmessage = (event: MessageEvent) => {
      handleRetryRequest(event)
    }
  }

  // Retry request handling
  function handleRetryRequest(event: MessageEvent) {
    const message = FileProtocol.parseMessage(event.data)

    if (message.type === 'retry') {
      if (typeof message.data === 'string') {
        const retryData = FileProtocol.parseRetryData(message.data)
        if (retryData) {
          resendMissingChunks(retryData)
        }
      } else {
        console.error('[ERR] Expected string data for retry message')
      }
    }
  }

  // Resend missing chunks
  async function resendMissingChunks(retryData: RetryData) {
    const { fileId, missingChunks } = retryData

    // Find sent file information
    const sentFileInfo = sentFiles.get(fileId)

    if (!sentFileInfo) {
      console.error('Transfer unavailable')
      return
    }

    // Resend missing chunks
    for (const chunkIdx of missingChunks) {
      if (chunkIdx < sentFileInfo.slices.length) {
        const slice = sentFileInfo.slices[chunkIdx]

        const fileReader = new FileReader()
        fileReader.onload = async e => {
          const chunkData = e.target?.result as ArrayBuffer
          const encodedChunk = FileProtocol.encodeFileChunk(
            fileId,
            chunkIdx,
            chunkData,
          )
          await sendData(encodedChunk)
        }

        fileReader.readAsArrayBuffer(slice)
      }
    }
  }

  // Data sending and queue management
  async function sendData(
    data: ArrayBuffer | Uint8Array | string,
    meta: boolean = false,
  ) {
    chunkQueue.push(data)
    await processQueue(meta)
  }

  async function processQueue(meta?: boolean) {
    let sendChannel: RTCDataChannel
    if (meta) {
      sendChannel = sendChannels.value[0]
    } else {
      const sendChannelIdx = Math.floor(
        Math.random() * connectStore.channelLimit,
      )
      sendChannel = sendChannels.value[sendChannelIdx]
    }

    while (
      chunkQueue.length > 0 &&
      sendChannel.bufferedAmount <= connectStore.maxBufferedAmount
    ) {
      let chunk = chunkQueue.shift()

      if (!(chunk instanceof ArrayBuffer) && !ArrayBuffer.isView(chunk)) {
        chunk = new TextEncoder().encode(chunk)
      }

      sendChannel.send(new Uint8Array(chunk as ArrayBuffer))
    }
  }

  // Main file sending function
  async function sendFiles(files: File[], type: string) {
    for (const file of files) {
      if (!checkSendFileAvailability(file.size)) continue
      const fileId = Array.from(
        window.crypto.getRandomValues(new Uint8Array(16)),
        n => n.toString(16).padStart(2, '0'),
      ).join('')
      const arrayIndex = uploadFileItems.value.length
      addUploadFileItem('', file.name, file.size, 0, type)
      const slices = FileChunkManager.sliceFile(file)
      sentFiles.set(fileId, { file, type, slices, arrayIndex })
      await sendMeta(type, file.name, file.size, fileId)
      let progress = 0
      for (const [idx, slice] of slices.entries()) {
        const bytes = await slice.arrayBuffer()
        await sendData(FileProtocol.encodeFileChunk(fileId, idx, bytes))
        progress += bytes.byteLength
        await updateFileItemAttirbute(arrayIndex, 'progress', progress)
      }
      await updateFileItemAttirbute(
        arrayIndex,
        'url',
        URL.createObjectURL(file),
      )
      await updateFileItemAttirbute(arrayIndex, 'success', true)
    }
  }

  // Enqueue a whole legacy header before yielding to another transfer.
  function sendMeta(type: string, name: string, size: number, id: string) {
    for (const [key, value] of [
      ['t', type],
      ['n', name],
      ['s', String(size)],
      ['i', id],
    ]) {
      chunkQueue.push(FileProtocol.encodeMetaMessage(key, value))
    }
    return processQueue(true)
  }

  // File sending availability check
  function checkSendFileAvailability(size: number): boolean {
    if (FileChunkManager.calculateExpectedChunks(size) > 65536) {
      window.alert('This version supports files up to 4080 MiB.')
      return false
    }
    if (size === 0) {
      console.error(`[ERR] File is empty`)
      return false
    }

    if (connectStore.getSendChannelState() !== 'open') {
      console.error('[ERR] Data channel is not open')
      return false
    }

    return true
  }

  // Text sending
  async function sendText(text: string) {
    await sendTextContent(text)
  }

  async function sendTextContent(text: string) {
    if (!checkSendTextAvailability(text)) return

    const index = uploadFileItems.value.length
    addUploadFileItem('', text, text.length, text.length, 'TRANSFER_TYPE_TEXT')
    await sendMeta(
      'TRANSFER_TYPE_TEXT',
      text,
      text.length,
      Array.from(window.crypto.getRandomValues(new Uint8Array(16)), n =>
        n.toString(16).padStart(2, '0'),
      ).join(''),
    )
    await updateFileItemAttirbute(index, 'success', true)
  }

  function checkSendTextAvailability(text: string): boolean {
    if (text === '') {
      console.error('[ERR] Text is empty')
      return false
    }

    if (connectStore.getSendChannelState() !== 'open') {
      console.error('[ERR] Data channel is not open')
      return false
    }

    return true
  }

  return {
    uploadFileItems,
    sendFiles,
    sendText,
    processQueue,
  }
})
