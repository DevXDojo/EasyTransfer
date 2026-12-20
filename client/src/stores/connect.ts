import { ref, watch, Ref } from 'vue'
import { defineStore, storeToRefs } from 'pinia'
import { useSettingStore } from '@/stores/setting'
import { io, Socket } from 'socket.io-client'
import { PeerConnectionConfig, RTCSessionDescriptionInit } from '@/types'
import { TRANSFER_CONFIG } from '@/config/transferConfig'

export const useConnectStore = defineStore('connect', () => {
  const settingStore = useSettingStore()
  const { maxConnectionNumber, iceServers } = storeToRefs(settingStore)

  const signalServerUrl =
    (process.env.VITE_SIGNAL_SERVER_URL as string | undefined) ||
    'https://signal.ch3nyang.top'
  let socket: Socket | null = null
  const peerConnection: Ref<RTCPeerConnection | null> = ref(null)
  const registered: Ref<boolean> = ref(false)
  const clientId: Ref<string> = ref('LOADING')
  const targetId: Ref<string> = ref('')
  let candidateQueue: RTCIceCandidateInit[] = []
  const isConnectSuccess: Ref<boolean> = ref(false)
  const sendChannels: Ref<RTCDataChannel[]> = ref([])
  const maxBufferedAmount = TRANSFER_CONFIG.maxBufferedAmount
  const channelLimit = ref(maxConnectionNumber.value)
  let reconnectTimer: number | undefined
  let timeout: number | undefined
  let caller = false
  const isConnecting = ref(false)

  function initializeConnection() {
    if (!socket) {
      socket = io(signalServerUrl)
      handleServerMsg()
    }
    sendChannels.value = []
    candidateQueue = []
    channelLimit.value = maxConnectionNumber.value
    const peerConnectionConfiguration: PeerConnectionConfig = {
      iceServers: iceServers.value,
    }

    peerConnection.value = new RTCPeerConnection(peerConnectionConfiguration)

    const pc = peerConnection.value
    pc.onconnectionstatechange = () => {
      if (pc !== peerConnection.value) return
      window.clearTimeout(reconnectTimer)
      if (
        pc.connectionState === 'failed' ||
        pc.connectionState === 'disconnected'
      ) {
        reconnectTimer = window.setTimeout(() => {
          if (pc !== peerConnection.value) return
          if (caller && registered.value) {
            pc.restartIce()
            connectTarget()
          } else timeout = window.setTimeout(disconnect, 25000)
        }, 3000)
      }
      if (pc.connectionState === 'connected') {
        window.clearTimeout(timeout)
        isConnecting.value = false
      }
    }
    establishDataChannel()
  }

  async function registerClient() {
    socket?.emit('register', maxConnectionNumber.value)
  }

  function disconnect() {
    window.clearTimeout(reconnectTimer)
    window.clearTimeout(timeout)
    const old = peerConnection.value
    peerConnection.value = null
    for (const c of sendChannels.value) {
      c.onclose = null
      c.onerror = null
      c.close()
    }
    old?.close()
    isConnectSuccess.value = false
    isConnecting.value = false
    targetId.value = ''
    caller = false
    initializeConnection()
  }

  function startTimeout() {
    window.clearTimeout(timeout)
    timeout = window.setTimeout(disconnect, 30000)
  }

  function connectTarget() {
    if (isConnecting.value) return
    caller = true
    startTimeout()
    isConnecting.value = true

    peerConnection.value
      ?.createOffer()
      .then(offer => peerConnection.value?.setLocalDescription(offer))
      .then(() => {
        socket?.emit(
          'offer',
          peerConnection.value?.localDescription,
          clientId.value,
          targetId.value,
        )
      })
      .catch(disconnect)

    sendIceCandidate()
  }

  function sendIceCandidate() {
    peerConnection.value!.onicecandidate = event => {
      if (event.candidate) {
        socket?.emit('candidate', event.candidate, targetId.value)
      }
    }
  }

  function handleServerMsg() {
    socket?.on('error', (error: string) => {
      console.error(`[ERROR] ${error}`)
      isConnecting.value = false
      isConnectSuccess.value = false
    })

    socket?.on('success', (id: string) => {
      clientId.value = id
      registered.value = true
    })

    socket?.on('disconnect', () => {
      registered.value = false
      socket?.once?.('connect', registerClient)
    })

    socket?.on(
      'offer',
      (sdp: RTCSessionDescriptionInit, id: string, number: number) => {
        if (isConnectSuccess.value && targetId.value !== id) return
        startTimeout()
        targetId.value = id
        channelLimit.value = Math.min(
          maxConnectionNumber.value,
          Math.max(1, Math.trunc(number) || 1),
        )

        isConnecting.value = true

        peerConnection.value
          ?.setRemoteDescription(new RTCSessionDescription(sdp))
          .then(() => peerConnection.value?.createAnswer())
          .then(answer => peerConnection.value?.setLocalDescription(answer))
          .then(() => {
            socket?.emit(
              'answer',
              peerConnection.value?.localDescription,
              clientId.value,
              targetId.value,
            )
          })
          .then(() => {
            addIceCandidate()
          })
          .catch(disconnect)

        sendIceCandidate()
      },
    )

    socket?.on('answer', (sdp: RTCSessionDescriptionInit, id: string) => {
      if (targetId.value === id) {
        peerConnection.value
          ?.setRemoteDescription(new RTCSessionDescription(sdp))
          .then(() => {
            addIceCandidate()
          })
          .catch(disconnect)
      } else {
        console.error('[ERROR] Received answer from unexpected id')
      }
    })

    socket?.on('candidate', (candidate: RTCIceCandidateInit) => {
      if (peerConnection.value?.remoteDescription) {
        peerConnection.value.addIceCandidate(new RTCIceCandidate(candidate))
      } else {
        candidateQueue.push(candidate)
      }
    })
  }

  function addIceCandidate() {
    while (candidateQueue.length) {
      peerConnection.value?.addIceCandidate(
        new RTCIceCandidate(candidateQueue.shift()!),
      )
    }
  }

  function establishDataChannel() {
    for (let index = 0; index < maxConnectionNumber.value; index++) {
      const channel = peerConnection.value?.createDataChannel(
        `fileTransfer${index}`,
        {
          ordered: true,
          protocol: 'et/2',
        },
      )

      if (channel) {
        channel.bufferedAmountLowThreshold = maxBufferedAmount

        channel.onopen = () => {
          if (getSendChannelState() === 'open') {
            window.clearTimeout(timeout)
            isConnecting.value = false
            isConnectSuccess.value = true
          }
        }

        channel.onerror = error => {
          console.error(`[ERR] Data channel error: ${error}`)
          isConnecting.value = false
          isConnectSuccess.value = false
        }

        channel.onclose = disconnect

        sendChannels.value.push(channel)
      }
    }
  }

  function getSendChannelState() {
    const sendChannelState = sendChannels.value.map(channel => {
      return channel.readyState
    })

    if (
      sendChannelState.length &&
      sendChannelState.every(state => state === 'open')
    ) {
      return 'open'
    } else {
      return 'pending'
    }
  }

  watch([iceServers, maxConnectionNumber], () => {
    if (peerConnection.value && !isConnectSuccess.value && !isConnecting.value)
      disconnect()
  })

  return {
    peerConnection,
    isConnectSuccess,
    registered,
    clientId,
    targetId,
    sendChannels,
    channelLimit,
    maxBufferedAmount,
    isConnecting,
    initializeConnection,
    registerClient,
    connectTarget,
    disconnect,
    getSendChannelState,
  }
})
